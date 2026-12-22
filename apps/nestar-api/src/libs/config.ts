import { ObjectId } from 'bson';

export const availableAgentSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews', 'memberRank'];
export const availableMemberSorts = ['createdAt', 'updatedAt', 'memberLikes', 'memberViews'];

export const availableOptions = ['propertyBarter', 'propertyRent'];  // Allowed values for search.options
export const availablePropertySorts = [  // Fields a client may sort properties by
	'createdAt',
	'updatedAt',
	'propertyLikes',
	'propertyViews',
	'propertyRank',
	'propertyPrice',
];

export const availableBoardArticleSorts = ['createdAt', 'updatedAt', 'articleLikes', 'articleViews'];  // Fields a client may sort articles by
export const availableCommentSorts = ['createdAt', 'updatedAt'];  // Fields a client may sort comments by

/** IMAGE CONFIGURATION **/
import { v4 as uuidv4 } from 'uuid';
import * as path from 'path';

export const validMimeTypes = ['image/png', 'image/jpg', 'image/jpeg'];
export const getSerialForImage = (filename: string) => {
	const ext = path.parse(filename).ext;
	return uuidv4() + ext;
};

export const shapeIntoMongoObjectId = (target: any) => {  // String id -> ObjectId; leaves an ObjectId as it is
	return typeof target === 'string' ? new ObjectId(target) : target;
};

export const lookupFollowingData = {  // Followings list: joins the followed member as followingData
	$lookup: {
		from: 'members',
		localField: 'followingId',
		foreignField: '_id',
		as: 'followingData',
	},
};

export const lookupFollowerData = {  // Followers list: joins the follower as followerData
	$lookup: {
		from: 'members',
		localField: 'followerId',
		foreignField: '_id',
		as: 'followerData',
	},
};

export const lookupMember = {  // Reusable $lookup stage: joins the owner as memberData
	$lookup: {
		from: 'members',  // Collection to join
		localField: 'memberId',  // Field in properties
		foreignField: '_id',  // Matching field in members
		as: 'memberData',  // Name of the new array field
	},
};