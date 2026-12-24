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
		// 3 ta service — comment qaysi narsaga yozilsa, o'shaning hisoblagichini oshirish uchun
		private readonly memberService: MemberService,
		private readonly propertyService: PropertyService,
		private readonly boardArticleService: BoardArticleService,
	) {}

	public async createComment(memberId: ObjectId, input: CommentInput): Promise<Comment> {
		input.memberId = memberId; // muallif (DTO'da @Field yo'q — frontend yubora olmaydi)
		// createdan oldin muallifni inputning ichiga qo'shib qo'yamiz.

		// result'ni try'dan TASHQARIDA e'lon qilamiz — pastda, try'dan keyin ham kerak bo'ladi
		let result: Comment = null;
		try {
			result = await this.commentModel.create(input); // bazaga yangi comment
		} catch (err) {
			console.log('Error, Service.model:', err.message);
			throw new BadRequestException(Message.CREATE_FAILED);
		}

		// comment yozilgan narsaning (uy / maqola / member) comment sonini +1 qilamiz
		// switch mantig'i pastdagi commentStatsModifier metodiga ko'chirildi — +1 va -1 uchun bitta joy
		await this.commentStatsModifier(input.commentGroup, input.commentRefId, 1);

		if (!result) throw new InternalServerErrorException(Message.CREATE_FAILED);
		return result;
	}

	public async updateComment(memberId: ObjectId, input: CommentUpdate): Promise<Comment> {
		const { _id, commentStatus } = input; // commentStatus — DELETE kelganini tekshirish uchun
		// shart: shu id + faqat o'zining commenti (memberId) + faqat ACTIVE
		const result = await this.commentModel
			.findOneAndUpdate({ _id: _id, memberId: memberId, commentStatus: CommentStatus.ACTIVE }, input, { new: true })
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED); // boshqaniki / ACTIVE emas / yo'q

		// YANGI: comment o'chirildi (soft delete) → u yozilgan joyning comment soni -1
		// commentGroup va commentRefId input'da YO'Q (CommentUpdate'da faqat _id, commentStatus, commentContent bor)
		// shuning uchun ularni bazadan qaytgan result'dan olamiz
		// qayta DELETE yuborilsa — comment endi ACTIVE emas, yuqorida UPDATE_FAILED bo'ladi → ikki marta -1 bo'lmaydi
		if (commentStatus === CommentStatus.DELETE) {
			await this.commentStatsModifier(result.commentGroup, result.commentRefId, -1);
		}

		return result;
	}

	public async getComments(memberId: ObjectId, input: CommentsInquiry): Promise<Comments> {
		const { commentRefId } = input.search;
		// filtr: faqat shu narsaga (commentRefId) yozilgan va ACTIVE commentlar
		const match: T = { commentRefId: commentRefId, commentStatus: CommentStatus.ACTIVE };
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC }; // standart: eng yangisi birinchi

		const result: Comments[] = await this.commentModel
			.aggregate([
				{ $match: match }, // filtr
				{ $sort: sort }, // tartiblash
				{
					$facet: {
						list: [
							{ $skip: (input.page - 1) * input.limit }, // oldingi sahifalarni tashlab ketish
							{ $limit: input.limit }, // shu sahifadagi miqdor
							// meLiked bu yerda kerak emas: commentga like bosilmaydi (LikeGroup'da COMMENT yo'q)
							lookupMember, // comment muallifini ulash → memberData: [ {...} ]
							{ $unwind: '$memberData' }, // massiv → obyekt
						],
						metaCounter: [{ $count: 'total' }], // jami commentlar soni
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0]; // { list, metaCounter }
	}

	/** ADMIN **/

	public async removeCommentByAdmin(input: ObjectId): Promise<Comment> {
		// findByIdAndDelete — id bo'yicha topib, bazadan butunlay o'chiradi
		// e'tibor: property/maqoladan farqli — DELETE statusi tekshirilmaydi (aktiv commentni ham o'chiradi)
		const result = await this.commentModel.findByIdAndDelete(input).exec(); // o'chirilgan hujjatni qaytaradi
		if (!result) throw new InternalServerErrorException(Message.REMOVE_FAILED);

		// YANGI: faqat AKTIV comment o'chirilgan bo'lsa → hisoblagich -1
		// DELETE statusdagi comment uchun -1 updateComment'da allaqachon bajarilgan — qayta kamaytirmaymiz
		if (result.commentStatus === CommentStatus.ACTIVE) {
			await this.commentStatsModifier(result.commentGroup, result.commentRefId, -1);
		}

		return result;
	}

	// YANGI: comment hisoblagichini o'zgartiruvchi yordamchi metod
	// commentGroup → qaysi kolleksiya (uy / maqola / member)
	// commentRefId → aynan qaysi hujjat
	// modifier → +1 (yaratildi) yoki -1 (o'chirildi)
	// private — faqat shu klass ichida ishlatiladi; void — hech narsa qaytarmaydi
	private async commentStatsModifier(commentGroup: CommentGroup, commentRefId: ObjectId, modifier: number): Promise<void> {
		switch (commentGroup) {
			case CommentGroup.PROPERTY: // uyga yozilgan comment → propertyComments
				await this.propertyService.propertyStatsEditor({ _id: commentRefId, targetKey: 'propertyComments', modifier });
				break; // break bo'lmasa keyingi case ham bajarilib ketadi
			case CommentGroup.ARTICLE: // maqolaga yozilgan comment → articleComments
				await this.boardArticleService.boardArticleStatsEditor({
					_id: commentRefId,
					targetKey: 'articleComments',
					modifier,
				});
				break;
			case CommentGroup.MEMBER: // member sahifasiga yozilgan comment → memberComments
				await this.memberService.memberStatsEditor({ _id: commentRefId, targetKey: 'memberComments', modifier });
				break;
		}
	}
}