import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { Like, MeLiked } from '../../libs/dto/like/like';
import { LikeInput } from '../../libs/dto/like/like.input';
import { Message } from '../../libs/enums/common.enum';
import { T } from '../../libs/types/common';
import { OrdinaryInquiry } from '../../libs/dto/property/property.input';
import { Properties } from '../../libs/dto/property/property';
import { LikeGroup } from '../../libs/enums/like.enum';
import { lookupFavorite } from '../../libs/config';

@Injectable()
export class LikeService {
	constructor(@InjectModel('Like') private readonly likeModel: Model<Like>) {}

	// TOGGLE = chiroq tugmasi: bir bossang yonadi, yana bossang o'chadi.
	// Like ham shunday: 1-bosish → like qo'yiladi, 2-bosish → like olib tashlanadi.
	// Qaytaradi: +1 yoki -1 (hisoblagichni qanchaga o'zgartirish kerakligi)
	public async toggleLike(input: LikeInput): Promise<number> {
		// shu odam shu narsaga oldin like bosganmi? — qidiramiz
		const search: T = { memberId: input.memberId, likeRefId: input.likeRefId };
		const exist = await this.likeModel.findOne(search).exec();
		let modifier = 1; // boshlang'ich taxmin: yangi like (+1)

		if (exist) {
			// BOR ekan → demak hozir "unlike" bosildi → o'chiramiz
			await this.likeModel.findOneAndDelete(search).exec();
			modifier = -1;
		} else {
			// YO'Q ekan → yangi like yaratamiz
			try {
				await this.likeModel.create(input);
			} catch (err) {
				console.log('Error, Service.model:', err.message);
				throw new BadRequestException(Message.CREATE_FAILED);
			}
		}

		console.log(`- Like modifier ${modifier} -`);
		return modifier; // chaqirgan service bu sonni ...Likes hisoblagichiga qo'shadi
	}

	// meLiked uchun: "shu odam shu narsaga like bosganmi?" — faqat TEKSHIRADI, hech narsa o'zgartirmaydi
	public async checkLikeExistence(input: LikeInput): Promise<MeLiked[]> {
		const { memberId, likeRefId } = input;
		const result = await this.likeModel.findOne({ memberId: memberId, likeRefId: likeRefId }).exec();
		// ternary operator:  shart ? (rost bo'lsa) : (yolg'on bo'lsa)
		return result ? [{ memberId: memberId, likeRefId: likeRefId, myFavorite: true }] : [];
	}

	// GET FAVORITES — "MEN like bosgan uylar".
	// Uylardan emas, LIKE'lardan boshlaymiz: kim nimaga like bosgani faqat likes'da yozilgan.
	//   1) likes: mening like'larim, faqat uylarga bosilganlari (likeGroup: PROPERTY)
	//   2) $lookup: har bir like'ning likeRefId'si bo'yicha uyning o'zini topamiz
	//   3) map: like'ni tashlab, faqat uyni qaytaramiz
	public async getFavoriteProperties(memberId: ObjectId, input: OrdinaryInquiry): Promise<Properties> {
		const { page, limit } = input;
		const match: T = { likeGroup: LikeGroup.PROPERTY, memberId: memberId };

		const data: T = await this.likeModel
			.aggregate([
				{ $match: match },
				{ $sort: { updatedAt: -1 } }, // oxirgisi birinchi
				{
					$lookup: {
						from: 'properties',
						localField: 'likeRefId', // like hujjatidagi uy id'si
						foreignField: '_id', // uyning o'z id'si
						as: 'favoriteProperty',
					},
				},
				{ $unwind: '$favoriteProperty' }, // [uy] → uy (bazadan butunlay o'chirilgan uy shu yerda tushib qoladi)
				{
					$facet: {
						list: [
							{ $skip: (page - 1) * limit },
							{ $limit: limit },
							lookupFavorite, // uyning egasi (agent) → favoriteProperty.memberData
							{ $unwind: '$favoriteProperty.memberData' },
						],
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();

		// data[0].list = [{ _id, likeRefId, ..., favoriteProperty: {uy} }, ...] — bu LIKE'lar ro'yxati.
		// Frontendga esa UYLAR kerak → map bilan har bir like'dan ichidagi uyni ajratib olamiz
		const result: Properties = { list: [], metaCounter: data[0].metaCounter };
		result.list = data[0].list.map((ele: T) => ele.favoriteProperty);

		return result;
	}
}