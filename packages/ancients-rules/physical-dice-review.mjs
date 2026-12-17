// Shared, pure physical-dice review protocol. Rule engines remain responsible
// for the authorized context, roller, dice count and accepted consequences.
// No state mutation, random source, board access or public event construction.
import {ANCIENTS_BATTLE_DIE_FACES} from './battle-dice.mjs';

export const validPhysicalFaces=(faces,count)=>Number.isSafeInteger(count)&&count>0&&Array.isArray(faces)&&faces.length===count&&
  [...faces].every(f=>ANCIENTS_BATTLE_DIE_FACES.includes(f));

export function physicalReviewPermissions(side,roller,review='AWAITING_DECLARATION',active=true){
  active=active&&['A','B'].includes(side)&&['A','B'].includes(roller);
  return {
    canDeclare:active&&side===roller&&review==='AWAITING_DECLARATION',
    canReview:active&&side!==roller&&review==='AWAITING_OPPONENT',
    canRetry:active&&side===roller&&review==='DISPUTED'
  };
}

// The caller maps these internal errors to its existing command-specific codes.
// A null declaration and an explicit AWAITING_DECLARATION both mean unrolled.
export function stepPhysicalReview({side,roller,declaration,count,action,faces,accept}){
  const permissions=physicalReviewPermissions(side,roller,declaration?.review??'AWAITING_DECLARATION');
  const deny=reason=>({accepted:false,reason});
  if(action==='DECLARE'){
    if(!permissions.canDeclare)return deny('NOT_AVAILABLE');
    if(!validPhysicalFaces(faces,count))return deny('INVALID_DECLARATION');
    return {accepted:true,decision:'DECLARED',declaration:{review:'AWAITING_OPPONENT',faces:[...faces]}};
  }
  if(action==='RETRY'){
    if(!permissions.canRetry)return deny('NOT_AVAILABLE');
    return {accepted:true,decision:'RETRY',declaration:null};
  }
  if(action!=='REVIEW'||!permissions.canReview||typeof accept!=='boolean')return deny('REVIEW_NOT_AVAILABLE');
  return accept?{accepted:true,decision:'ACCEPTED',declaration:null,faces:[...declaration.faces]}:
    {accepted:true,decision:'DISPUTED',declaration:{review:'DISPUTED',faces:[...declaration.faces]}};
}
