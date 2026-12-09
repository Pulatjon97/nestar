import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { GqlContextType, GqlExecutionContext } from '@nestjs/graphql';
import { stringify } from 'querystring';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
	private readonly logger: Logger = new Logger();

	public intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
		// functional reactive programming sample
		const recordTime = Date.now();
		const requestType = context.getType<GqlContextType>();

		if (requestType === 'http') {
			/* (1) Develop if needed! */
		} else if (requestType === 'graphql') {
			/* (2) Print Request */
			const gqlContetxt = GqlExecutionContext.create(context);
			console.log('gqlContetxt', gqlContetxt.getContext().req.body);
			this.logger.log(`${stringify(gqlContetxt.getContext().req.body)}`, 'REQUEST');
			/* (2) Errors handing via GraphQL */

			/*(3) No Errors giving Response below */

			return next.handle().pipe(
				tap((context) => {
					const responseTime = Date.now() - recordTime;
					this.logger.log(`${this.stringify(context)} - ${responseTime}ms \n\n`, 'RESPONSE');
				}),
			);
		}

		return next.handle();
	}
	private stringify(context: ExecutionContext): string {
		return JSON.stringify(context).slice(0, 75);
	}
}
