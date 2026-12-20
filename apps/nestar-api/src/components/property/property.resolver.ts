import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { PropertyService } from './property.service';
import { Properties, Property } from '../../libs/dto/property/property';
import { AgentPropertiesInquiry, AllPropertiesInquiry, PropertiesInquiry, PropertyInput } from '../../libs/dto/property/property.input';
import { PropertyUpdate } from '../../libs/dto/property/property.update';
import { MemberType } from '../../libs/enums/member.enum';
import { Roles } from '../auth/decorators/roles.decorator';
import { UseGuards } from '@nestjs/common';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthMember } from '../auth/decorators/authMember.decorator';
import type { ObjectId } from 'mongoose';
import { WithoutGuard } from '../auth/guards/without.guard';
import { shapeIntoMongoObjectId } from '../../libs/config';

@Resolver()  // Marks this class as a GraphQL resolver (the API entry layer)
export class PropertyResolver {
	constructor(private readonly propertyService: PropertyService) {}  // Nest injects PropertyService (DI) so the resolver can call it

	@Roles(MemberType.AGENT)  // Only members whose memberType is AGENT may call this
	@UseGuards(RolesGuard)  // RolesGuard checks the Bearer token and the role from @Roles
	@Mutation(() => Property)  // GraphQL mutation that returns one Property
	public async createProperty(  // createProperty: an agent adds a new property
		@Args('input') input: PropertyInput,  // The input object from the request, validated by class-validator
		@AuthMember('_id') memberId: ObjectId,  // Takes _id of the logged-in member from the verified token
	): Promise<Property> {
		console.log('Mutation: createProperty');
		input.memberId = memberId;  // The owner is always the logged-in agent, never the client

		return await this.propertyService.createProperty(input);  // Business logic lives in the service
	}

	@UseGuards(WithoutGuard)  // Guests allowed; if a token is sent, the member is still identified
	@Query((returns) => Property)  // GraphQL query that returns one Property
	public async getProperty(  // getProperty: open one property page
		@Args('propertyId') input: string,  // The property id arrives from the client as a string
		@AuthMember('_id') memberId: ObjectId,  // Takes _id of the logged-in member from the verified token
	): Promise<Property> {
		console.log('Query: getProperty');
		const propertyId = shapeIntoMongoObjectId(input);  // Convert the string id into a MongoDB ObjectId
		return await this.propertyService.getProperty(memberId, propertyId);  // memberId is null for guests, so no view is recorded
	}

	@Roles(MemberType.AGENT)  // Only members whose memberType is AGENT may call this
	@UseGuards(RolesGuard)  // RolesGuard checks the Bearer token and the role from @Roles
	@Mutation((returns) => Property)  // GraphQL mutation that returns the changed Property
	public async updateProperty(  // updateProperty: an agent edits one of their own properties
		@Args('input') input: PropertyUpdate,  // Only _id is required; every other field is optional
		@AuthMember('_id') memberId: ObjectId,  // Takes _id of the logged-in member from the verified token
	): Promise<Property> {
		console.log('Mutation: updateProperty');
		input._id = shapeIntoMongoObjectId(input._id);  // String id -> ObjectId so MongoDB can match it
		return await this.propertyService.updateProperty(memberId, input);  // memberId makes sure agents only edit their own property
	}

	@UseGuards(WithoutGuard)  // Guests allowed; if a token is sent, the member is still identified
	@Query((returns) => Properties)  // Returns a page: { list, metaCounter }
	public async getProperties(  // getProperties: public list with filters, sort and paging
		@Args('input') input: PropertiesInquiry,  // page, limit, sort, direction and search filters
		@AuthMember('_id') memberId: ObjectId,  // Takes _id of the logged-in member from the verified token
	): Promise<Properties> {
		console.log('Query: getProperties');
		return await this.propertyService.getProperties(memberId, input);  // The service builds the $match and runs the aggregation
	}

	@Roles(MemberType.AGENT)  // Only members whose memberType is AGENT may call this
	@UseGuards(RolesGuard)  // RolesGuard checks the Bearer token and the role from @Roles
	@Query((returns) => Properties)  // Returns a page: { list, metaCounter }
	public async getAgentProperties(  // getAgentProperties: an agent sees only their own properties
		@Args('input') input: AgentPropertiesInquiry,  // Paging plus an optional propertyStatus filter
		@AuthMember('_id') memberId: ObjectId,  // Takes _id of the logged-in member from the verified token
	): Promise<Properties> {
		console.log('Query: getAgentProperties');
		return await this.propertyService.getAgentProperties(memberId, input);  // memberId comes from the token, not from the client
	}


	/** ADMIN **/  // Endpoints below are for the admin panel only

	@Roles(MemberType.ADMIN)  // Only members whose memberType is ADMIN may call this
	@UseGuards(RolesGuard)  // RolesGuard checks the Bearer token and the role from @Roles
	@Query((returns) => Properties)  // Returns a page: { list, metaCounter }
	public async getAllPropertiesByAdmin(  // getAllPropertiesByAdmin: admin sees every property, any status
		@Args('input') input: AllPropertiesInquiry,  // Paging plus status / location filters
		@AuthMember('_id') memberId: ObjectId,  // Takes _id of the logged-in member from the verified token
	): Promise<Properties> {
		console.log('Query: getAllPropertiesByAdmin');
		return await this.propertyService.getAllPropertiesByAdmin(input);  // No owner filter: the admin can see all agents' properties
	}

	@Roles(MemberType.ADMIN)  // Only members whose memberType is ADMIN may call this
	@UseGuards(RolesGuard)  // RolesGuard checks the Bearer token and the role from @Roles
	@Mutation((returns) => Property)  // GraphQL mutation that returns the changed Property
	public async updatePropertyByAdmin(@Args('input') input: PropertyUpdate): Promise<Property> {  // Admin edits any ACTIVE property (no owner check)
		console.log('Mutation: updatePropertyByAdmin');
		input._id = shapeIntoMongoObjectId(input._id);  // String id -> ObjectId so MongoDB can match it
		return await this.propertyService.updatePropertyByAdmin(input);  // Same update logic, but not limited to one agent
	}

	@Roles(MemberType.ADMIN)  // Only members whose memberType is ADMIN may call this
	@UseGuards(RolesGuard)  // RolesGuard checks the Bearer token and the role from @Roles
	@Mutation((returns) => Property)  // GraphQL mutation that returns the changed Property
	public async removePropertyByAdmin(@Args('propertyId') input: string): Promise<Property> {  // Admin permanently deletes a property already marked DELETE
		console.log('Mutation: removePropertyByAdmin');
		const propertyId = shapeIntoMongoObjectId(input);  // Convert the string id into a MongoDB ObjectId
		return await this.propertyService.removePropertyByAdmin(propertyId);  // Hard delete from the database
	}
}
