import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { BoardArticle, BoardArticles } from '../../libs/dto/board-article/board-article';
import {
	AllBoardArticlesInquiry,
	BoardArticleInput,
	BoardArticlesInquiry,
} from '../../libs/dto/board-article/board-article.input';
import { BoardArticleUpdate } from '../../libs/dto/board-article/board-article.update';
import { Direction, Message } from '../../libs/enums/common.enum';
import { BoardArticleStatus } from '../../libs/enums/board-article.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import { StatisticModifier, T } from '../../libs/types/common';
import { lookupMember, shapeIntoMongoObjectId } from '../../libs/config';
import { MemberService } from '../member/member.service';
import { ViewService } from '../view/view.service';

@Injectable()
export class BoardArticleService {
	constructor(
		@InjectModel('BoardArticle') private readonly boardArticleModel: Model<BoardArticle>, // the model registered in the module
		private readonly memberService: MemberService,
		private readonly viewService: ViewService,
	) {}

	public async createBoardArticle(memberId: ObjectId, input: BoardArticleInput): Promise<BoardArticle> {
		input.memberId = memberId; // the author (the DTO has no @Field — the frontend cannot send it)
		// Before create, we put the author inside the input.
		try {
			const result = await this.boardArticleModel.create(input); // new article in the database
			// the author's article count +1
			await this.memberService.memberStatsEditor({
				_id: memberId,
				targetKey: 'memberArticles',
				modifier: 1,
			}); 

			return result;
		} catch (err) {
			console.log('Error, Service.model:', err.message);
			throw new BadRequestException(Message.CREATE_FAILED);
		}
	}

	public async getBoardArticle(memberId: ObjectId, articleId: ObjectId): Promise<BoardArticle> {
		// only ACTIVE articles — deleted ones are not shown
		const search: T = {
			_id: articleId,
			articleStatus: BoardArticleStatus.ACTIVE,
		};

		// .lean() → plain JS object: so we can add memberData and do articleViews++ later
		const targetBoardArticle: BoardArticle = await this.boardArticleModel.findOne(search).lean().exec();
		if (!targetBoardArticle) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		// if logged in — record the view
		if (memberId) {
			const viewInput = { memberId: memberId, viewRefId: articleId, viewGroup: ViewGroup.ARTICLE };
			const newView = await this.viewService.recordView(viewInput); // a new View if not viewed before, otherwise null
			if (newView) {
				await this.boardArticleStatsEditor({ _id: articleId, targetKey: 'articleViews', modifier: 1 }); // +1 in the database
				targetBoardArticle.articleViews++; // +1 in the local object too (it was fetched before the increment)
			}

			// meLiked — in later lessons
		}

		// author data; null → don't record a view on the author's profile
		targetBoardArticle.memberData = await this.memberService.getMember(null, targetBoardArticle.memberId);
		return targetBoardArticle;
	}

	public async updateBoardArticle(memberId: ObjectId, input: BoardArticleUpdate): Promise<BoardArticle> {
		const { _id, articleStatus } = input;

		// condition: this id + only their own article (memberId) + only ACTIVE
		const result = await this.boardArticleModel
			.findOneAndUpdate({ _id: _id, memberId: memberId, articleStatus: BoardArticleStatus.ACTIVE }, input, {
				new: true, // returns the updated document
			})
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED); // someone else's / not ACTIVE / not found

		// if it is a soft delete — the author's article count -1
		// (unlike property, no date is written, so there is no soldAt-style bug)
		if (articleStatus === BoardArticleStatus.DELETE) {
			await this.memberService.memberStatsEditor({
				_id: memberId,
				targetKey: 'memberArticles',
				modifier: -1,
			});
		}

		return result;
	}

	public async getBoardArticles(memberId: ObjectId, input: BoardArticlesInquiry): Promise<BoardArticles> {
		const { articleCategory, text } = input.search;
		const match: T = { articleStatus: BoardArticleStatus.ACTIVE }; // starting filter: active only
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC }; // default: newest first

		// filters — built right here instead of shapeMatchQuery (few fields)
		if (articleCategory) match.articleCategory = articleCategory; // FREE / RECOMMEND / NEWS / HUMOR
		if (text) match.articleTitle = { $regex: new RegExp(text, 'i') }; // search in the title, case-insensitive
		if (input.search?.memberId) {
			match.memberId = shapeIntoMongoObjectId(input.search.memberId); // in aggregation, string → ObjectId is required
		}
		console.log('match:', match);

		const result = await this.boardArticleModel
			.aggregate([
				{ $match: match }, // filter
				{ $sort: sort }, // sorting
				{
					$facet: {
						list: [
							{ $skip: (input.page - 1) * input.limit }, // skip the previous pages
							{ $limit: input.limit }, // the number of items on this page
							// meLiked — in later lessons
							lookupMember, // join the author → memberData: [ {...} ]
							{ $unwind: '$memberData' }, // array to object: [ {...} ] → {...}
						],
						metaCounter: [{ $count: 'total' }], // total number of articles
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0]; // { list, metaCounter }
	}

	/** ADMIN **/

	public async getAllBoardArticlesByAdmin(input: AllBoardArticlesInquiry): Promise<BoardArticles> {
		const { articleStatus, articleCategory } = input.search;
		const match: T = {}; // empty — no restriction for the admin, DELETE is visible too
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC };

		if (articleStatus) match.articleStatus = articleStatus;
		if (articleCategory) match.articleCategory = articleCategory;

		const result = await this.boardArticleModel
			.aggregate([
				{ $match: match },
				{ $sort: sort },
				{
					$facet: {
						list: [
							{ $skip: (input.page - 1) * input.limit },
							{ $limit: input.limit },
							lookupMember,
							{ $unwind: '$memberData' },
						],
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();
		// aggregate always returns an array → check with .length (Yahyo's version used !result, which never works)
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0];
	}

	public async updateBoardArticleByAdmin(input: BoardArticleUpdate): Promise<BoardArticle> {
		const { _id, articleStatus } = input;

		// no memberId condition — the admin updates any article
		const result = await this.boardArticleModel
			.findOneAndUpdate({ _id: _id, articleStatus: BoardArticleStatus.ACTIVE }, input, { new: true })
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED);

		if (articleStatus === BoardArticleStatus.DELETE) {
			// result.memberId — the article's AUTHOR (not the admin) gets -1
			await this.memberService.memberStatsEditor({
				_id: result.memberId,
				targetKey: 'memberArticles',
				modifier: -1,
			});
		}

		return result;
	}

	public async removeBoardArticleByAdmin(articleId: ObjectId): Promise<BoardArticle> {
		// only an article already set to DELETE — an active one can't be removed by accident
		const search: T = { _id: articleId, articleStatus: BoardArticleStatus.DELETE };
		const result = await this.boardArticleModel.findOneAndDelete(search).exec(); // permanently removes it from the database
		if (!result) throw new InternalServerErrorException(Message.REMOVE_FAILED);

		return result; // memberArticles doesn't decrease here — it already got -1 when set to DELETE
	}

	// universal counter: changes any numeric field with $inc
	public async boardArticleStatsEditor(input: StatisticModifier): Promise<BoardArticle> {
		const { _id, targetKey, modifier } = input;
		return await this.boardArticleModel
			.findByIdAndUpdate(_id, { $inc: { [targetKey]: modifier } }, { new: true }) // [targetKey] — computed key
			.exec();
	}
}