import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { Follower, Followers, Following, Followings } from '../../libs/dto/follow/follow';
import { FollowInquiry } from '../../libs/dto/follow/follow.input';
import { Direction, Message } from '../../libs/enums/common.enum';
import { T } from '../../libs/types/common';
import {
	lookupAuthMemberFollowed,
	lookupAuthMemberLiked,
	lookupFollowerData,
	lookupFollowingData,
} from '../../libs/config';
import { MemberService } from '../member/member.service';

// IKKI SO'ZNI ESLAB QOL (misol: Goga Martinni kuzatadi):
//   followerId  = Goga  → kuzatayotgan (obunachi)
//   followingId = Martin → kuzatilayotgan
@Injectable()
export class FollowService {
	constructor(
		@InjectModel('Follow') private readonly followModel: Model<Follower | Following>,
		private readonly memberService: MemberService,
	) {}

	// OBUNA BO'LISH — 4 qadam
	public async subscribe(followerId: ObjectId, followingId: ObjectId): Promise<Follower> {
		// 1) o'zingga o'zing obuna bo'la olmaysan.
		//    ObjectId — obyekt, ularni === bilan to'g'ridan-to'g'ri solishtirib bo'lmaydi,
		//    shuning uchun .toString() bilan matnga aylantirib solishtiramiz
		if (followerId.toString() === followingId.toString()) {
			throw new InternalServerErrorException(Message.SELF_SUBSCRIPTION_DENIED);
		}

		// 2) Martin umuman bormi? (yo'q bo'lsa getMember o'zi xato beradi)
		//    null — "kim ko'ryapti" yo'q, ya'ni Martinga view yozilmasin
		const targetMember = await this.memberService.getMember(null, followingId);
		if (!targetMember) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		// 3) bazaga Follow hujjatini yozamiz (pastdagi yordamchi metod)
		const result = await this.registerSubscription(followerId, followingId);

		// 4) ikkala odamning hisoblagichi:
		//    Goga: "kuzatayotganlarim" +1 | Martin: "obunachilarim" +1
		await this.memberService.memberStatsEditor({ _id: followerId, targetKey: 'memberFollowings', modifier: 1 });
		await this.memberService.memberStatsEditor({ _id: followingId, targetKey: 'memberFollowers', modifier: 1 });

		return result;
	}

	// OBUNANI BEKOR QILISH — subscribe'ning teskarisi
	public async unsubscribe(followerId: ObjectId, followingId: ObjectId): Promise<Follower> {
		// Martin bormi?
		const targetMember = await this.memberService.getMember(null, followingId);
		if (!targetMember) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		// Follow hujjatini o'chiramiz. Topilmasa — demak Goga Martinga obuna bo'lmagan ekan
		const result = await this.followModel.findOneAndDelete({ followingId: followingId, followerId: followerId }).exec();
		if (!result) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		// hisoblagichlar -1
		await this.memberService.memberStatsEditor({ _id: followerId, targetKey: 'memberFollowings', modifier: -1 });
		await this.memberService.memberStatsEditor({ _id: followingId, targetKey: 'memberFollowers', modifier: -1 });

		return result;
	}

	// "Goga KIMLARNI kuzatyapti?" → bazadan followerId = Goga bo'lgan hujjatlarni olamiz
	public async getMemberFollowings(memberId: ObjectId, input: FollowInquiry): Promise<Followings> {
		const { page, limit, search } = input;
		// followerId berilmagan bo'lsa — kimning ro'yxati ekanini bilmaymiz → xato
		if (!search?.followerId) throw new InternalServerErrorException(Message.BAD_REQUEST);
		const match: T = { followerId: search?.followerId };
		console.log('match:', match);

		const result = await this.followModel
			.aggregate([
				{ $match: match }, // faqat Goganing obunalari
				{ $sort: { createdAt: Direction.DESC } }, // eng oxirgi obuna — birinchi
				{
					$facet: {
						list: [
							{ $skip: (page - 1) * limit },
							{ $limit: limit },
							// ro'yxatdagi odam = kuzatilayotgan → uning id'si followingId maydonida
							lookupAuthMemberLiked(memberId, '$followingId'), // MEN unga like bosganmanmi? → meLiked
							// MEN uni kuzatyapmanmi? → meFollowed
							lookupAuthMemberFollowed({ followerId: memberId, followingId: '$followingId' }),
							lookupFollowingData, // followingId bo'yicha o'sha odamning profilini ulaymiz
							{ $unwind: '$followingData' }, // massiv → obyekt
						],
						metaCounter: [{ $count: 'total' }], // jami nechta
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0];
	}

	// "Martinni KIMLAR kuzatyapti?" → bazadan followingId = Martin bo'lgan hujjatlarni olamiz
	public async getMemberFollowers(memberId: ObjectId, input: FollowInquiry): Promise<Followers> {
		const { page, limit, search } = input;
		if (!search?.followingId) throw new InternalServerErrorException(Message.BAD_REQUEST);
		const match: T = { followingId: search?.followingId };
		console.log('match:', match);

		const result = await this.followModel
			.aggregate([
				{ $match: match }, // faqat Martinga qilingan obunalar
				{ $sort: { createdAt: Direction.DESC } },
				{
					$facet: {
						list: [
							{ $skip: (page - 1) * limit },
							{ $limit: limit },
							// ro'yxatdagi odam = obunachi → endi uning id'si followerId maydonida
							lookupAuthMemberLiked(memberId, '$followerId'), // MEN unga like bosganmanmi? → meLiked
							// MEN ham uni kuzatyapmanmi? → meFollowed (followingId'ga obunachining id'sini beramiz)
							lookupAuthMemberFollowed({ followerId: memberId, followingId: '$followerId' }),
							lookupFollowerData, // followerId bo'yicha obunachining profilini ulaymiz
							{ $unwind: '$followerData' },
						],
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);

		return result[0];
	}

	// yordamchi: Follow hujjatini yaratadi.
	// Goga Martinga 2-marta obuna bo'lmoqchi bo'lsa — unique index xato beradi → catch → "Create failed!"
	private async registerSubscription(followerId: ObjectId, followingId: ObjectId): Promise<Follower> {
		try {
			return await this.followModel.create({ followingId: followingId, followerId: followerId });
		} catch (err) {
			console.log('Error, Service.model:', err.message);
			throw new BadRequestException(Message.CREATE_FAILED);
		}
	}
}