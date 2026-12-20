import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { Properties, Property } from '../../libs/dto/property/property';
import { Direction, Message } from '../../libs/enums/common.enum';
import {
	AgentPropertiesInquiry,
	AllPropertiesInquiry,
	PropertiesInquiry,
	PropertyInput,
} from '../../libs/dto/property/property.input';
import { MemberService } from '../member/member.service';
import { StatisticModifier, T } from '../../libs/types/common';
import { PropertyStatus } from '../../libs/enums/property.enum';
import { ViewGroup } from '../../libs/enums/view.enum';
import { ViewService } from '../view/view.service';
import { PropertyUpdate } from '../../libs/dto/property/property.update';
import moment from 'moment';
import { lookupMember, shapeIntoMongoObjectId } from '../../libs/config';

@Injectable()  // Lets Nest create this service and inject it where it is needed
export class PropertyService {
	constructor(
		@InjectModel('Property') private readonly propertyModel: Model<Property>,  // Mongoose model for the 'properties' collection
		private memberService: MemberService,  // Used to update member stats and load the owner's data
		private viewService: ViewService,  // Used to record one view per member per property
	) {}

	public async createProperty(input: PropertyInput): Promise<Property> {
		try {
			const result = await this.propertyModel.create(input);  // Save the new property in MongoDB
			await this.memberService.memberStatsEditor({
				_id: result.memberId,  // The agent who created the property
				targetKey: 'memberProperties',  // The member's property counter
				modifier: 1,  // +1: the agent now owns one more property
			});
			return result;
		} catch (err) {
			console.log('Error, Service.model:', err.message);
			throw new BadRequestException(Message.CREATE_FAILED);  // e.g. a validation or duplicate-key error
		}
	}

	public async getProperty(memberId: ObjectId, propertyId: ObjectId): Promise<Property> {  // One property page + view counting
		const search: T = {
			_id: propertyId,
			propertyStatus: PropertyStatus.ACTIVE,  // Only ACTIVE properties can be found here
		};

		const targetProperty: Property = await this.propertyModel.findOne(search).lean().exec();  // lean() returns a plain JS object, so we can add fields to it
		if (!targetProperty) throw new InternalServerErrorException(Message.NO_DATA_FOUND);  // Wrong id, or the property is not ACTIVE

		if (memberId) {  // Only logged-in members are counted as views
			const viewInput = { memberId: memberId, viewRefId: propertyId, viewGroup: ViewGroup.PROPERTY };  // Who viewed what (a property)
			const newView = await this.viewService.recordView(viewInput);  // Returns null if this member already viewed it
			if (newView) {  // Count each member only once
				await this.propertyStatsEditor({ _id: propertyId, targetKey: 'propertyViews', modifier: 1 });  // propertyViews + 1 in the database
				targetProperty.propertyViews++;  // Also +1 in the object we return, so the response is up to date
			}

			// meLiked
		}

		targetProperty.memberData = await this.memberService.getMember(null, targetProperty.memberId);  // Attach the owner (agent) info to the response
		return targetProperty;
	}

	public async propertyStatsEditor(input: StatisticModifier): Promise<Property> {  // Generic +/- counter helper (views, likes, ...)
		const { _id, targetKey, modifier } = input;
		return await this.propertyModel
			.findByIdAndUpdate(
				_id,
				{ $inc: { [targetKey]: modifier } },  // $inc adds modifier to the field named by targetKey
				{
					new: true,  // Return the document after the update, not before
				},
			)
			.exec();
	}

	public async updateProperty(memberId: ObjectId, input: PropertyUpdate): Promise<Property> {  // Agent edits their own ACTIVE property
		let { propertyStatus, soldAt, deletedAt } = input;  // Take these three out of the input to check the status change
		const search: T = {
			_id: input._id,
			memberId: memberId,  // Owner check: the property must belong to this member
			propertyStatus: PropertyStatus.ACTIVE,  // Only ACTIVE properties can be found here
		};

		if (propertyStatus === PropertyStatus.SOLD) soldAt = moment().toDate();  // Mark the sale time (note: kept local, not saved to input)
		else if (propertyStatus === PropertyStatus.DELETE) deletedAt = moment().toDate();  // Mark the delete time (note: kept local, not saved to input)

		const result = await this.propertyModel
			.findOneAndUpdate(search, input, {  // Find by search, apply the changes in input
				new: true,  // Return the document after the update, not before
			})
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED);  // Not found, not owner, or not ACTIVE

		if (soldAt || deletedAt) {  // Sold or deleted: no longer counts as an active listing
			await this.memberService.memberStatsEditor({
				_id: memberId,
				targetKey: 'memberProperties',  // The member's property counter
				modifier: -1,  // -1 from the agent's property counter
			});
		}

		return result;
	}

	public async getProperties(memberId: ObjectId, input: PropertiesInquiry): Promise<Properties> {  // Public list with filters + paging
		const match: T = { propertyStatus: PropertyStatus.ACTIVE };  // Visitors only ever see ACTIVE properties
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC };  // Default: newest first

		this.shapeMatchQuery(match, input);  // Add the search filters to match
		console.log('match:', match);

		const result = await this.propertyModel
			.aggregate([
				{ $match: match },  // 1) Keep only matching documents
				{ $sort: sort },  // 2) Sort them
				{
					$facet: {  // 3) Run two pipelines on the same data at once
						list: [
							{ $skip: (input.page - 1) * input.limit },  // Skip the earlier pages
							{ $limit: input.limit },  // Take one page
							// meLiked
							lookupMember,  // Join the owner from 'members' into memberData
							{ $unwind: '$memberData' },  // memberData array -> single object
						],
						metaCounter: [{ $count: 'total' }],  // Total number of matches, for pagination
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);  // aggregate always returns an array

		return result[0];  // $facet gives one document: { list, metaCounter }
	}

	private shapeMatchQuery(match: T, input: PropertiesInquiry): void {  // Turns the search object into MongoDB conditions
		const {
			memberId,
			locationList,
			roomsList,
			bedsList,
			typeList,
			periodsRange,
			pricesRange,
			squaresRange,
			options,
			text,
		} = input.search;
		if (memberId) match.memberId = shapeIntoMongoObjectId(memberId);  // Properties of one agent
		if (locationList) match.propertyLocation = { $in: locationList };  // $in: any of the given locations
		if (roomsList) match.propertyRooms = { $in: roomsList };  // Any of the given room counts
		if (bedsList) match.propertyBeds = { $in: bedsList };  // Any of the given bed counts
		if (typeList) match.propertyType = { $in: typeList };  // Any of the given types (APARTMENT, VILLA, HOUSE)

		if (pricesRange) match.propertyPrice = { $gte: pricesRange.start, $lte: pricesRange.end };  // Price between start and end
		if (periodsRange) match.createdAt = { $gte: periodsRange.start, $lte: periodsRange.end };  // Created between two dates
		if (squaresRange) match.propertySquare = { $gte: squaresRange.start, $lte: squaresRange.end };  // Size between start and end

		if (text) match.propertyTitle = { $regex: new RegExp(text, 'i') };  // Title contains text, case-insensitive
		if (options) {
			match['$or'] = options.map((ele) => {  // $or: barter OR rent (at least one is true)
				return { [ele]: true };
			});
		}
	}
	public async getAgentProperties(memberId: ObjectId, input: AgentPropertiesInquiry): Promise<Properties> {  // The agent's own list in their dashboard
		const { propertyStatus } = input.search;
		if (propertyStatus === PropertyStatus.DELETE) throw new BadRequestException(Message.NOT_ALLOWED_REQUEST);  // Agents can't list deleted ones

		const match: T = {
			memberId: memberId,  // Owner check: the property must belong to this member
			propertyStatus: propertyStatus ?? { $ne: PropertyStatus.DELETE },  // Given status, or everything except DELETE
		};
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC };  // Default: newest first

		const result = await this.propertyModel
			.aggregate([
				{ $match: match },  // 1) Keep only matching documents
				{ $sort: sort },  // 2) Sort them
				{
					$facet: {  // 3) Run two pipelines on the same data at once
						list: [
							{ $skip: (input.page - 1) * input.limit },  // Skip the earlier pages
							{ $limit: input.limit },  // Take one page
							lookupMember,  // Join the owner from 'members' into memberData
							{ $unwind: '$memberData' },  // memberData array -> single object
						],
						metaCounter: [{ $count: 'total' }],  // Total number of matches, for pagination
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);  // aggregate always returns an array

		return result[0];  // $facet gives one document: { list, metaCounter }
	}

	public async getAllPropertiesByAdmin(input: AllPropertiesInquiry): Promise<Properties> {  // Admin list: all agents, all statuses
		const { propertyStatus, propertyLocationList } = input.search;  // The two admin filters
		const match: T = {};  // Empty match = every property
		const sort: T = { [input?.sort ?? 'createdAt']: input?.direction ?? Direction.DESC };  // Default: newest first

		if (propertyStatus) match.propertyStatus = propertyStatus;  // Optional: only one status
		if (propertyLocationList) match.propertyLocation = { $in: propertyLocationList };  // Optional: only these locations

		const result = await this.propertyModel
			.aggregate([
				{ $match: match },  // 1) Keep only matching documents
				{ $sort: sort },  // 2) Sort them
				{
					$facet: {  // 3) Run two pipelines on the same data at once
						list: [
							{ $skip: (input.page - 1) * input.limit },  // Skip the earlier pages
							{ $limit: input.limit },  // Take one page
							lookupMember,  // Join the owner from 'members' into memberData
							{ $unwind: '$memberData' },  // memberData array -> single object
						],
						metaCounter: [{ $count: 'total' }],  // Total number of matches, for pagination
					},
				},
			])
			.exec();
		if (!result.length) throw new InternalServerErrorException(Message.NO_DATA_FOUND);  // aggregate always returns an array

		return result[0];  // $facet gives one document: { list, metaCounter }
	}

	public async updatePropertyByAdmin(input: PropertyUpdate): Promise<Property> {  // Like updateProperty, but without the owner check
		let { propertyStatus, soldAt, deletedAt } = input;  // Take these three out of the input to check the status change
		const search: T = {
			_id: input._id,
			propertyStatus: PropertyStatus.ACTIVE,  // Only ACTIVE properties can be found here
		};

		if (propertyStatus === PropertyStatus.SOLD) soldAt = moment().toDate();  // Mark the sale time (note: kept local, not saved to input)
		else if (propertyStatus === PropertyStatus.DELETE) deletedAt = moment().toDate();  // Mark the delete time (note: kept local, not saved to input)

		const result = await this.propertyModel
			.findOneAndUpdate(search, input, {  // Find by search, apply the changes in input
				new: true,  // Return the document after the update, not before
			})
			.exec();
		if (!result) throw new InternalServerErrorException(Message.UPDATE_FAILED);  // Not found, not owner, or not ACTIVE

		if (soldAt || deletedAt) {  // Sold or deleted: no longer counts as an active listing
			await this.memberService.memberStatsEditor({
				_id: result.memberId,  // Decrease the counter of the property's owner, not the admin
				targetKey: 'memberProperties',  // The member's property counter
				modifier: -1,  // -1 from the agent's property counter
			});
		}

		return result;
	}


	public async removePropertyByAdmin(propertyId: ObjectId): Promise<Property> {  // Permanent delete (only after it was marked DELETE)
		const search: T = { _id: propertyId, propertyStatus: PropertyStatus.DELETE };  // Safety: only properties already in DELETE status
		const result = await this.propertyModel.findOneAndDelete(search).exec();  // Removes the document from MongoDB for good
		if (!result) throw new InternalServerErrorException(Message.REMOVE_FAILED);  // Not found, or it was not DELETE yet

		return result;
	}
}
