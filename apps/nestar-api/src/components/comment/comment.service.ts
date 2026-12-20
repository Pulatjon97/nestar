import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { Comment, Comments } from '../../libs/dto/comment/comment';
import { CommentInput, CommentsInquiry } from '../../libs/dto/comment/comment.input';
import { CommentUpdate } from '../../libs/dto/comment/comment.update';
import { Direction, Message } from '../../libs/enums/common.enum';
import { CommentGroup, CommentStatus } from '../../libs/enums/comment.enum';
import { T } from '../../libs/types/common';
import { lookupMember } from '../../libs/config';
import { MemberService } from '../member/member.service';
import { PropertyService } from '../property/property.service';
import { BoardArticleService } from '../board-article/board-article.service';

@Injectable()
export class CommentService {
	constructor(
		@InjectModel('Comment') private readonly commentModel: Model<Comment>,
		// 3 services — to increase the counter of whatever the comment is written on
		private readonly memberService: MemberService,
		private readonly propertyService: PropertyService,
		private readonly boardArticleService: BoardArticleService,
	) {}

	public async createComment(memberId: ObjectId, input: CommentInput): Promise<Comment> {
		input.memberId = memberId; // the author (the DTO has no @Field — the frontend cannot send it)
		// Before create, we put the author inside the input.

		// declare result OUTSIDE the try — it is needed below, after the try too
		let result: Comment = null;
		try {
			result = await this.commentModel.create(input); // new comment in the database
		} catch (err) {
			console.log('Error, Service.model:', err.message);
			throw new BadRequestException(Message.CREATE_FAILED);
		}

		// +1 to the comment count of the thing it was written on (property / article / member)
		// the switch logic moved to the commentStatsModifier method below — one place for +1 and -1
		await this.commentStatsModifier(input.commentGroup, input.commentRefId, 1);

		if (!result) throw new InternalServerErrorException(Message.CREATE_FAILED);
		return result;
	}

	public async updateComment(memberId: ObjectId, input: CommentUpdate): Promise<Comment> {
		const { _id, commentStatus } = input; // commentStatus — to check whether DELETE was sent
		// condition: this id + only their own comment (memberId) + only ACTIVE
		const result = await this.commentModel
			.findOneAndUpdate({ _id: _id, memberId: memberId, commentStatus: CommentStatus.ACTIVE }, input, { new: true })
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED); // someone else's / not ACTIVE / not found

		// NEW: the comment was deleted (soft delete) → comment count of where it was written -1
		// commentGroup and commentRefId are NOT in the input (CommentUpdate only has _id, commentStatus, commentContent)
		// so we take them from the result returned by the database
		// if DELETE is sent again — the comment is no longer ACTIVE, so UPDATE_FAILED happens above → never -1 twice
		if (commentStatus === CommentStatus.DELETE) {
			await this.commentStatsModifier(result.commentGroup, result.commentRefId, -1);
		}

		return result;
	}

	public async getComments(memberId: ObjectId, input: CommentsInquiry): Promise<Comments> {
		const { commentRefId } = input.search;
		// filter: only ACTIVE comments written on this thing (commentRefId)
		const match: T = { commentRefId: commentRefId, commentStatus: CommentStatus.ACTIVE };
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC }; // default: newest first

		const result: Comments[] = await this.commentModel
			.aggregate([
				{ $match: match }, // filter
				{ $sort: sort }, // sorting
				{
					$facet: {
						list: [
							{ $skip: (input.page - 1) * input.limit }, // skip the previous pages
							{ $limit: input.limit }, // the number of items on this page
							// meLiked — in later lessons
							lookupMember, // join the comment's author → memberData: [ {...} ]
							{ $unwind: '$memberData' }, // array → object
						],
						metaCounter: [{ $count: 'total' }], // total number of comments
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0]; // { list, metaCounter }
	}

	/** ADMIN **/

	public async removeCommentByAdmin(input: ObjectId): Promise<Comment> {
		// findByIdAndDelete — finds by id and permanently removes it from the database
		// note: unlike property/article, the DELETE status is not checked (an active comment is removed too)
		const result = await this.commentModel.findByIdAndDelete(input).exec(); // returns the deleted document
		if (!result) throw new InternalServerErrorException(Message.REMOVE_FAILED);

		// NEW: only if an ACTIVE comment was removed → counter -1
		// for a comment already in DELETE status, the -1 was done in updateComment — don't decrease again
		if (result.commentStatus === CommentStatus.ACTIVE) {
			await this.commentStatsModifier(result.commentGroup, result.commentRefId, -1);
		}

		return result;
	}

	// NEW: helper method that changes the comment counter
	// commentGroup → which collection (property / article / member)
	// commentRefId → which exact document
	// modifier → +1 (created) or -1 (deleted)
	// private — used only inside this class; void — returns nothing
	private async commentStatsModifier(commentGroup: CommentGroup, commentRefId: ObjectId, modifier: number): Promise<void> {
		switch (commentGroup) {
			case CommentGroup.PROPERTY: // comment on a property → propertyComments
				await this.propertyService.propertyStatsEditor({ _id: commentRefId, targetKey: 'propertyComments', modifier });
				break; // without break, the next case would run too
			case CommentGroup.ARTICLE: // comment on an article → articleComments
				await this.boardArticleService.boardArticleStatsEditor({
					_id: commentRefId,
					targetKey: 'articleComments',
					modifier,
				});
				break;
			case CommentGroup.MEMBER: // comment on a member's page → memberComments
				await this.memberService.memberStatsEditor({ _id: commentRefId, targetKey: 'memberComments', modifier });
				break;
		}
	}
}