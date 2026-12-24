import { ObjectId } from 'bson';
import { T } from './types/common';

export const availableAgentSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews', 'memberRank'];
export const availableMemberSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews'];

export const availableOptions = ['propertyBarter', 'propertyRent'];
export const availablePropertySorts = [
	'createdAt',
	'updatedAt',
	'propertyLikes',
	'propertyViews',
	'propertyRank',
	'propertyPrice',
];
export const availableBoardArticleSorts = ['createdAt', 'updatedAt', 'articleLikes', 'articleViews'];
export const availableCommentSorts = ['createdAt', 'updatedAt'];

// IMAGE CONFIGURATION (config.js)
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';

export const validMimeTypes = ['image/png', 'image/jpg', 'image/jpeg'];
export const getSerialForImage = (filename: string) => {
	const ext = path.parse(filename).ext;
	return uuidv4() + ext;
};

export const shapeIntoMongoObjectId = (target: any) => {
	return typeof target === 'string' ? new ObjectId(target) : target;
};

// LOOKUP AUTH MEMBER LIKED — RO'YXATDAGI har bir narsa uchun: "MEN shunga like bosganmanmi?"
// getProperty'da bitta uy bor edi → checkLikeExistence yetardi.
// getProperties'da 10 ta uy bor → har biriga alohida so'rov yubormaslik uchun shu lookup bitta so'rovda hammasini tekshiradi.
//   memberId    — MEN (tokendan)
//   targetRefId — tekshirilayotgan narsaning id'si QAYSI maydonda turibdi ('$_id' — standart: uy, maqola, agentning o'z id'si)
export const lookupAuthMemberLiked = (memberId: T, targetRefId: string = '$_id') => {
	return {
		$lookup: {
			from: 'likes', // qaysi kolleksiyadan qidiramiz
			// let — tashqaridagi qiymatlarni pipeline ichiga olib kiradigan o'zgaruvchilar.
			// Pipeline ichida ular $$ bilan o'qiladi: $$localMemberId
			let: {
				localLikeRefId: targetRefId, // masalan: shu uyning _id si
				localMemberId: memberId, // men
				localMyFavorite: true, // natijaga qo'yiladigan tayyor "true"
			},
			pipeline: [
				{
					$match: {
						// $expr — $match ichida o'zgaruvchi ($$) bilan solishtirishga ruxsat beradi
						$expr: {
							$and: [
								// $likeRefId — likes'dagi maydon (bitta $), $$localLikeRefId — let'dagi o'zgaruvchi (ikkita $)
								{ $eq: ['$likeRefId', '$$localLikeRefId'] }, // like SHU narsaga bosilganmi?
								{ $eq: ['$memberId', '$$localMemberId'] }, // like'ni MEN bosganmanmi?
							],
						},
					},
				},
				{
					// faqat MeLiked DTO'dagi 3 ta maydonni qoldiramiz (1 — ol, 0 — olma)
					$project: {
						_id: 0,
						memberId: 1,
						likeRefId: 1,
						myFavorite: '$$localMyFavorite', // bazada yo'q maydon — o'zimiz qo'shamiz: true
					},
				},
			],
			as: 'meLiked', // bosgan bo'lsam [{..., myFavorite: true}], bosmagan bo'lsam []
		},
	};
};

interface LookupAuthFollowed {
	followerId: T; // MEN (tokendan)
	followingId: string; // ro'yxatdagi odamning id'si qaysi maydonda: '$followingId' yoki '$followerId'
}

// LOOKUP AUTH MEMBER FOLLOWED — ro'yxatdagi har bir odam uchun: "MEN shu odamni kuzatyapmanmi?"
// Tuzilishi yuqoridagi lookupAuthMemberLiked bilan bir xil, faqat likes o'rniga follows
export const lookupAuthMemberFollowed = (input: LookupAuthFollowed) => {
	const { followerId, followingId } = input;

	return {
		$lookup: {
			from: 'follows',
			let: {
				localFollowerId: followerId, // men
				localFollowingId: followingId, // ro'yxatdagi odam
				localMyFavorite: true,
			},
			pipeline: [
				{
					$match: {
						$expr: {
							$and: [
								{ $eq: ['$followerId', '$$localFollowerId'] }, // kuzatayotgan — MENmi?
								{ $eq: ['$followingId', '$$localFollowingId'] }, // kuzatilayotgan — SHU odammi?
							],
						},
					},
				},
				{
					$project: {
						_id: 0,
						followerId: 1,
						followingId: 1,
						myFollowing: '$$localMyFavorite',
					},
				},
			],
			as: 'meFollowed', // kuzatayotgan bo'lsam [{..., myFollowing: true}], aks holda []
		},
	};
};

export const lookupMember = {
	$lookup: {
		from: 'members',
		localField: 'memberId',
		foreignField: '_id',
		as: 'memberData',
	},
};

// getMemberFollowings uchun: follow hujjatidagi followingId bo'yicha members'dan
// kuzatilayotgan odamning profilini topib, followingData ga qo'yadi
export const lookupFollowingData = {
	$lookup: {
		from: 'members',
		localField: 'followingId',
		foreignField: '_id',
		as: 'followingData',
	},
};

// getMemberFollowers uchun: followerId bo'yicha obunachining profilini topib, followerData ga qo'yadi
export const lookupFollowerData = {
	$lookup: {
		from: 'members',
		localField: 'followerId',
		foreignField: '_id',
		as: 'followerData',
	},
};

// getFavorites uchun: uy allaqachon favoriteProperty ichida turibdi,
// shuning uchun egasining id'sini ham, natijani ham NUQTA orqali o'sha uyning ichidan olamiz/qo'yamiz
export const lookupFavorite = {
	$lookup: {
		from: 'members',
		localField: 'favoriteProperty.memberId', // uyning egasi (agent)
		foreignField: '_id',
		as: 'favoriteProperty.memberData', // agent profili uyning ICHIGA qo'yiladi
	},
};

// getVisited uchun: xuddi shunday, faqat uy visitedProperty ichida
export const lookupVisited = {
	$lookup: {
		from: 'members',
		localField: 'visitedProperty.memberId',
		foreignField: '_id',
		as: 'visitedProperty.memberData',
	},
};