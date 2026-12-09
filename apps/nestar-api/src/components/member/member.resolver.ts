import { Args, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { MemberService } from './member.service';
import { LoginInput, MemberInput } from '../../libs/dto/member/member.input';
import { Member } from '../../libs/dto/member/member';

@Resolver(() => Member)
export class MemberResolver {
	constructor(private readonly memberService: MemberService) {}

	@ResolveField(() => Date)
	public created(@Parent() member: Member & { createdAt?: Date }): Date {
		return (member.created ?? member.createdAt) as Date;
	}

	@ResolveField(() => Date)
	public updated(@Parent() member: Member & { updatedAt?: Date }): Date {
		return (member.updated ?? member.updatedAt) as Date;
	}

	@Mutation(() => Member)
	public async signup(@Args('input') input: MemberInput): Promise<Member> {
		return this.memberService.signup(input);
	}

	// (1) PIPE + GUARD + INTERCEPTOR[req]
	@Mutation(() => Member)
	public async login(@Args('input') input: LoginInput): Promise<Member> {
		console.log('Mutation: login');
		return this.memberService.login(input);
	}

	// (3) INTERCEPTOR[res]
	@Mutation(() => String)
	public async updateMember(): Promise<string> {
		console.log('Mutation: updateMember');
		return this.memberService.updateMember();
	}

	@Query(() => String)
	public async getMember(): Promise<string> {
		console.log('Query: getMember');
		return this.memberService.getMember();
	}
}