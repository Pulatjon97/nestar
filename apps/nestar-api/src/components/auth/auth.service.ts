import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bycrypt from 'bcryptjs';
import { Member } from '../../libs/dto/member/member';
import { T } from '../../libs/types/common';
import { shapeIntoMongoObjectId } from '../../libs/config';

@Injectable()
export class AuthService {
	constructor(private jwtService: JwtService) {}
	public async hashPassword(memberPassword: string): Promise<string> {
		const salt = await bycrypt.genSalt();
		return await bycrypt.hash(memberPassword, salt);
	}

	public async comparePassword(password: string, hashedPassword: string): Promise<boolean> {
		return await bycrypt.compare(password, hashedPassword);
	}

	public async createToken(member: Member): Promise<string> {
		console.log('member: ', member);
		const payload: T = {};
		const source = member as unknown as T; // Mongoose docs carry a hidden `_doc` field the Member DTO doesn't declare

		Object.keys(source['_doc'] ? source['_doc'] : source).map((ele) => {
			payload[`${ele}`] = source[`${ele}`];
		});
		delete payload.memberPassword;
		console.log('payload: ', payload);

		return await this.jwtService.signAsync(payload);
	}

	public async verifyToken(token: string): Promise<Member> {
		const member = await this.jwtService.verifyAsync(token);
        member._id = shapeIntoMongoObjectId(member._id);
		return member;
	}
}
