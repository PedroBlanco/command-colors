/** Fail closed at the generic HTTP projection boundary (SEC-001). */
export function publicReadError(result) {
  if (result?.code === 'UNAUTHENTICATED' || result?.status === 401)
    return {status:401,code:'UNAUTHENTICATED'};
  if (result?.code === 'NOT_FOUND' || result?.status === 404)
    return {status:404,code:'NOT_FOUND'};
  if (result?.code === 'SECTION_LAB_INTERNAL_ONLY' || result?.status === 'LAB_ONLY')
    return {status:409,code:'SECTION_LAB_INTERNAL_ONLY'};
  return null;
}
export function matchesPublicActor(state,matchId,actor) {
  return !!state && state.matchId===matchId && state.you===actor && !publicReadError(state);
}
export function publicMutationReply(result,matchId,actor) {
  const error=publicReadError(result);
  if(error)return [error.status,{code:error.code}];
  if(result?.code==='SECTION_LAB_MODE_ACTIVE')return [409,{code:'SECTION_LAB_MODE_ACTIVE'}];
  if(result?.code==='FORBIDDEN')return [403,{code:'FORBIDDEN'}];
  if(!result||!Number.isInteger(result.status)||result.status<200||result.status>599||
     typeof result.code!=='string')return [503,{code:'SERVICE_UNAVAILABLE'}];
  if(result.view!=null&&!matchesPublicActor(result.view,matchId,actor))
    return [503,{code:'SERVICE_UNAVAILABLE'}];
  return [result.status,{code:result.code,...(result.view?{state:result.view}:{})}];
}
