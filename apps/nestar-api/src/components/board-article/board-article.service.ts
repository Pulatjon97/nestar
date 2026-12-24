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
import { lookupAuthMemberLiked, lookupMember, shapeIntoMongoObjectId } from '../../libs/config';
import { MemberService } from '../member/member.service';
import { ViewService } from '../view/view.service';
import { LikeService } from '../like/like.service';
import { LikeInput } from '../../libs/dto/like/like.input';
import { LikeGroup } from '../../libs/enums/like.enum';

@Injectable()
export class BoardArticleService {
	constructor(
		@InjectModel('BoardArticle') private readonly boardArticleModel: Model<BoardArticle>, // modulda ro'yxatdan o'tgan model
		private readonly memberService: MemberService,
		private readonly viewService: ViewService,
		private readonly likeService: LikeService,
	) {}

	public async createBoardArticle(memberId: ObjectId, input: BoardArticleInput): Promise<BoardArticle> {
		input.memberId = memberId; // muallif (DTO'da @Field yo'q — frontend yubora olmaydi)
		// createdan oldin muallifni inputning ichiga qo'shib qo'yamiz.
		try {
			const result = await this.boardArticleModel.create(input); // bazaga yangi maqola
			// muallifning maqolalar soni +1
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
		// faqat ACTIVE maqola — o'chirilgani ko'rinmaydi
		const search: T = {
			_id: articleId,
			articleStatus: BoardArticleStatus.ACTIVE,
		};

		// .lean() → oddiy JS obyekt: keyin memberData qo'shish va articleViews++ qilish mumkin
		const targetBoardArticle: BoardArticle = await this.boardArticleModel.findOne(search).lean().exec();
		if (!targetBoardArticle) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		// login qilgan bo'lsa — ko'rishni yozamiz
		if (memberId) {
			const viewInput = { memberId: memberId, viewRefId: articleId, viewGroup: ViewGroup.ARTICLE };
			const newView = await this.viewService.recordView(viewInput); // oldin ko'rmagan bo'lsa yangi View, aks holda null
			if (newView) {
				await this.boardArticleStatsEditor({ _id: articleId, targetKey: 'articleViews', modifier: 1 }); // bazada +1
				targetBoardArticle.articleViews++; // qo'ldagi obyektda ham +1 (u oshirishdan oldin olingan)
			}

			// meLiked: "MEN shu maqolaga like bosganmanmi?" → frontend yurakchani qizil yoki bo'sh qiladi
			// (faqat login qilganlarga — shu if(memberId) ichida; mehmon uchun meLiked bo'lmaydi)
			const likeInput = { memberId: memberId, likeRefId: articleId, likeGroup: LikeGroup.ARTICLE };
			targetBoardArticle.meLiked = await this.likeService.checkLikeExistence(likeInput);
		}

		// muallif ma'lumoti; null → muallif profiliga view yozilmasin
		targetBoardArticle.memberData = await this.memberService.getMember(null, targetBoardArticle.memberId);
		return targetBoardArticle;
	}

	public async updateBoardArticle(memberId: ObjectId, input: BoardArticleUpdate): Promise<BoardArticle> {
		const { _id, articleStatus } = input;

		// shart: shu id + faqat o'zining maqolasi (memberId) + faqat ACTIVE
		const result = await this.boardArticleModel
			.findOneAndUpdate({ _id: _id, memberId: memberId, articleStatus: BoardArticleStatus.ACTIVE }, input, {
				new: true, // yangilangan holatni qaytaradi
			})
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED); // boshqaniki / ACTIVE emas / yo'q

		// soft delete bo'lsa — muallifning maqolalar soni -1
		// (property'dagidek sana yozilmaydi, shuning uchun soldAt kabi xato yo'q)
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
		const match: T = { articleStatus: BoardArticleStatus.ACTIVE }; // boshlang'ich filtr: faqat aktiv
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC }; // standart: eng yangisi birinchi

		// filtrlar — shapeMatchQuery o'rniga shu yerning o'zida (maydon kam)
		if (articleCategory) match.articleCategory = articleCategory; // FREE / RECOMMEND / NEWS / HUMOR
		if (text) match.articleTitle = { $regex: new RegExp(text, 'i') }; // sarlavhada qidirish, harf katta-kichikligi farqsiz
		if (input.search?.memberId) {
			match.memberId = shapeIntoMongoObjectId(input.search.memberId); // aggregation'da string → ObjectId shart
		}
		console.log('match:', match);

		const result = await this.boardArticleModel
			.aggregate([
				{ $match: match }, // filtr
				{ $sort: sort }, // tartiblash
				{
					$facet: {
						list: [
							{ $skip: (input.page - 1) * input.limit }, // oldingi sahifalarni tashlab ketish
							{ $limit: input.limit }, // shu sahifadagi miqdor
							lookupAuthMemberLiked(memberId), // MEN shu maqolaga like bosganmanmi? → meLiked
							lookupMember, // muallifni ulash → memberData: [ {...} ]
							{ $unwind: '$memberData' }, // massivni obyektga: [ {...} ] → {...}
						],
						metaCounter: [{ $count: 'total' }], // jami maqolalar soni
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0]; // { list, metaCounter }
	}

	// LIKE TARGET BOARD ARTICLE — 3 qadam:
	//   1) maqola bormi va ACTIVE'mi? (yo'q narsaga like bosib bo'lmaydi)
	//   2) LikeService.toggleLike → like qo'yadi yoki olib tashlaydi, +1 / -1 qaytaradi
	//   3) shu +1 / -1 ni articleLikes hisoblagichiga qo'shamiz ($inc)
	// Natija: yangilangan maqola (articleLikes soni bilan) frontendga qaytadi
	public async likeTargetBoardArticle(memberId: ObjectId, likeRefId: ObjectId): Promise<BoardArticle> {
		// 1) maqola bormi va ACTIVE'mi? (sotilgan/o'chirilganiga like bosib bo'lmaydi)
		const target = await this.boardArticleModel
			.findOne({ _id: likeRefId, articleStatus: BoardArticleStatus.ACTIVE })
			.exec();
		if (!target) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		const input: LikeInput = {
			memberId: memberId,
			likeRefId: likeRefId,
			likeGroup: LikeGroup.ARTICLE,
		};

		// 2) toggle: oldin bosgan bo'lsa -1 (unlike), bosmagan bo'lsa +1 (like)
		const modifier = await this.likeService.toggleLike(input);
		// 3) articleLikes += modifier
		const result = await this.boardArticleStatsEditor({ _id: likeRefId, targetKey: 'articleLikes', modifier: modifier });

		if (!result) throw new InternalServerErrorException(Message.SOMETHING_WENT_WRONG);
		return result;
	}

	/** ADMIN **/

	public async getAllBoardArticlesByAdmin(input: AllBoardArticlesInquiry): Promise<BoardArticles> {
		const { articleStatus, articleCategory } = input.search;
		const match: T = {}; // bo'sh — admin uchun cheklov yo'q, DELETE ham ko'rinadi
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
		// aggregate doim massiv qaytaradi → .length bilan tekshiramiz (Yahyoda !result edi, u hech qachon ishlamaydi)
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0];
	}

	public async updateBoardArticleByAdmin(input: BoardArticleUpdate): Promise<BoardArticle> {
		const { _id, articleStatus } = input;

		// memberId sharti yo'q — admin istalgan maqolani yangilaydi
		const result = await this.boardArticleModel
			.findOneAndUpdate({ _id: _id, articleStatus: BoardArticleStatus.ACTIVE }, input, { new: true })
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED);

		if (articleStatus === BoardArticleStatus.DELETE) {
			// result.memberId — maqola MUALLIFI (admin emas) ning soni -1
			await this.memberService.memberStatsEditor({
				_id: result.memberId,
				targetKey: 'memberArticles',
				modifier: -1,
			});
		}

		return result;
	}

	public async removeBoardArticleByAdmin(articleId: ObjectId): Promise<BoardArticle> {
		// faqat oldin DELETE qilingan maqola — aktivini tasodifan o'chirib bo'lmaydi
		const search: T = { _id: articleId, articleStatus: BoardArticleStatus.DELETE };
		const result = await this.boardArticleModel.findOneAndDelete(search).exec(); // bazadan butunlay o'chiradi
		if (!result) throw new InternalServerErrorException(Message.REMOVE_FAILED);

		return result; // memberArticles bu yerda kamaymaydi — DELETE paytida allaqachon -1 bo'lgan
	}

	// universal hisoblagich: istalgan raqamli maydonni $inc bilan o'zgartiradi
	public async boardArticleStatsEditor(input: StatisticModifier): Promise<BoardArticle> {
		const { _id, targetKey, modifier } = input;
		return await this.boardArticleModel
			.findByIdAndUpdate(_id, { $inc: { [targetKey]: modifier } }, { new: true }) // [targetKey] — computed key
			.exec();
	}
}