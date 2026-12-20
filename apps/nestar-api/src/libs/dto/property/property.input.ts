import { Field, InputType, Int } from '@nestjs/graphql';
import { IsIn, IsInt, IsNotEmpty, IsOptional, Length, Min } from 'class-validator';
import type { ObjectId } from 'mongoose';
import { PropertyLocation, PropertyStatus, PropertyType } from '../../enums/property.enum';
import { availableOptions, availablePropertySorts } from '../../config';
import { Direction } from '../../enums/common.enum';

@InputType()
export class PropertyInput {
	@IsNotEmpty()
	@Field(() => PropertyType)
	propertyType: PropertyType;

	@IsNotEmpty()
	@Field(() => PropertyLocation)
	propertyLocation: PropertyLocation;

	@IsNotEmpty()
	@Length(3, 100)
	@Field(() => String)
	propertyAddress: string;
 
	@IsNotEmpty()
	@Length(3, 100)
	@Field(() => String)
	propertyTitle: string;

	@IsNotEmpty()
	@Field(() => Number)
	propertyPrice: number;

	@IsNotEmpty()
	@Field(() => Number)
	propertySquare: number;

	@IsNotEmpty()
	@IsInt()
	@Min(1)
	@Field(() => Int)
	propertyBeds: number;

	@IsNotEmpty()
	@IsInt()
	@Min(1)
	@Field(() => Int)
	propertyRooms: number;

	@IsNotEmpty()
	@Field(() => [String])
	propertyImages: string[];

	@IsOptional()
	@Length(5, 500)
	@Field(() => String, { nullable: true })
	propertyDesc?: string;

	@IsOptional()
	@Field(() => Boolean, { nullable: true })
	propertyBarter?: boolean;

	@IsOptional()
	@Field(() => Boolean, { nullable: true })
	propertyRent?: boolean;

	memberId?: ObjectId;

	@IsOptional()
	@Field(() => Date, { nullable: true })
	constructedAt?: Date;
}

@InputType()
export class PricesRange {  // A min-max price filter
	@Field(() => Int)
	start: number;

	@Field(() => Int)
	end: number;
}

@InputType()
export class SquaresRange {  // A min-max size filter
	@Field(() => Int)
	start: number;

	@Field(() => Int)
	end: number;
}

@InputType()
export class PeriodsRange {  // A from-to date filter (createdAt)
	@Field(() => Date)
	start: Date;

	@Field(() => Date)
	end: Date;
}

@InputType()
class PISearch {  // Search filters for getProperties (not exported: only used inside this file)
	@IsOptional()
	@Field(() => String, { nullable: true })
	memberId?: ObjectId;

	@IsOptional()
	@Field(() => [PropertyLocation], { nullable: true })
	locationList?: PropertyLocation[];  // e.g. [SEOUL, BUSAN]

	@IsOptional()
	@Field(() => [PropertyType], { nullable: true })
	typeList?: PropertyType[];  // e.g. [APARTMENT, VILLA]

	@IsOptional()
	@Field(() => [Int], { nullable: true })
	roomsList?: Number[];  // e.g. [2, 3]

	@IsOptional()
	@Field(() => [Int], { nullable: true })
	bedsList?: Number[];  // e.g. [1, 2]

	@IsOptional()
	@IsIn(availableOptions, { each: true })  // Each option must be propertyBarter or propertyRent
	@Field(() => [String], { nullable: true })
	options?: string[];  // Boolean fields that must be true (combined with $or)

	@IsOptional()
	@Field(() => PricesRange, { nullable: true })
	pricesRange?: PricesRange;

	@IsOptional()
	@Field(() => PeriodsRange, { nullable: true })
	periodsRange?: PeriodsRange;

	@IsOptional()
	@Field(() => SquaresRange, { nullable: true })
	squaresRange?: SquaresRange;

	@IsOptional()
	@Field(() => String, { nullable: true })
	text?: string;  // Searched inside propertyTitle
}

@InputType()
export class PropertiesInquiry {  // Input of getProperties: paging + sort + filters
	@IsNotEmpty()
	@Min(1)
	@Field(() => Int)
	page: number;  // Which page (starts at 1)

	@IsNotEmpty()
	@Min(1)
	@Field(() => Int)
	limit: number;  // How many items per page

	@IsOptional()
	@IsIn(availablePropertySorts)  // Only fields listed in config.ts can be sorted by
	@Field(() => String, { nullable: true })
	sort?: string;  // Field to sort by; default createdAt

	@IsOptional()
	@Field(() => Direction, { nullable: true })
	direction?: Direction;  // ASC (1) or DESC (-1); default DESC

	@IsNotEmpty()
	@Field(() => PISearch)
	search: PISearch;  // Required, but can be an empty object {}
}

@InputType()
class APISearch {  // Agent filter: only by status
	@IsOptional()
	@Field(() => PropertyStatus, { nullable: true })
	propertyStatus?: PropertyStatus;
}

@InputType()
export class AgentPropertiesInquiry {  // Input of getAgentProperties
	@IsNotEmpty()
	@Min(1)
	@Field(() => Int)
	page: number;  // Which page (starts at 1)

	@IsNotEmpty()
	@Min(1)
	@Field(() => Int)
	limit: number;  // How many items per page

	@IsOptional()
	@IsIn(availablePropertySorts)  // Only fields listed in config.ts can be sorted by
	@Field(() => String, { nullable: true })
	sort?: string;  // Field to sort by; default createdAt

	@IsOptional()
	@Field(() => Direction, { nullable: true })
	direction?: Direction;  // ASC (1) or DESC (-1); default DESC

	@IsNotEmpty()
	@Field(() => APISearch)
	search: APISearch;  // {} = all of the agent's properties except DELETE
}

@InputType()
class ALPISearch {  // Admin filters: status and locations
	@IsOptional()
	@Field(() => PropertyStatus, { nullable: true })
	propertyStatus?: PropertyStatus;

	@IsOptional()
	@Field(() => [PropertyLocation], { nullable: true })
	propertyLocationList?: PropertyLocation[];  // Admin can filter by several locations
}

@InputType()
export class AllPropertiesInquiry {  // Input of getAllPropertiesByAdmin
	@IsNotEmpty()
	@Min(1)
	@Field(() => Int)
	page: number;  // Which page (starts at 1)

	@IsNotEmpty()
	@Min(1)
	@Field(() => Int)
	limit: number;  // How many items per page

	@IsOptional()
	@IsIn(availablePropertySorts)  // Only fields listed in config.ts can be sorted by
	@Field(() => String, { nullable: true })
	sort?: string;  // Field to sort by; default createdAt

	@IsOptional()
	@Field(() => Direction, { nullable: true })
	direction?: Direction;  // ASC (1) or DESC (-1); default DESC

	@IsNotEmpty()
	@Field(() => ALPISearch)
	search: ALPISearch;  // {} = every property in the database
}