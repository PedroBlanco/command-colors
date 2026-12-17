// Local test fixture only: synthetic scenario, no private assets or public listener.
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {openSqliteComposition} from '../../packages/sqlite-store/sqlite.mjs';
import {createAncientsLoopbackSetup} from '../../packages/ancients-rules/loopback-demo-setup.mjs';
import {createAccessGateway} from '../../packages/local-api/gateway.mjs';
import assert from 'node:assert/strict';
const [file,port]=process.argv.slice(2);
const password=process.env.CCW_FIXTURE_PASSWORD;
const fresh=!existsSync(file),app=openSqliteComposition({file});
let matchId=null;
if(fresh){
 const token={};
 for(const handle of ['alice','bob']){
  assert.equal((await app.identity.provisionAccount({handle,password})).ok,true);
  token[handle]=(await app.identity.logIn({handle,password})).token;
 }
 ({matchId}=app.invitations.createMatch({sessionToken:token.alice}));
 const invitation=app.invitations.issueInvitation({sessionToken:token.alice,matchId,targetHandle:'bob'});
 assert.equal(app.invitations.acceptInvitation({sessionToken:token.bob,invitationToken:invitation.token}).ok,true);
 const cfg={...createAncientsLoopbackSetup(),victoryTargets:{A:1,B:1},movementTerrain:[],handSizes:{A:2,B:2},
  randomIndex:()=>0,board:{units:[{id:'unitA',side:'A',col:2,row:4},{id:'unitB',side:'B',col:3,row:4}],leaders:[]},
  movementUnitTypes:{unitA:'LIGHT_INFANTRY',unitB:'HEAVY_INFANTRY'},
  cardInstances:['ORDER_2_LEFT','ORDER_2_RIGHT','ORDER_3_LEFT','ORDER_3_RIGHT','FIRST_STRIKE','ORDER_4_RIGHT'].map((definitionId,i)=>({definitionId,instanceId:'fixture_card_'+i}))};
 assert.equal(app.getStore(matchId).initializeExperimentalSectionHistory({sessionToken:token.alice,trustedSetup:cfg}).status,201);
}
let gateway;
const server=createServer((req,res)=>gateway.emit('request',req,res));
server.listen(Number(port),'127.0.0.1',()=>{
 const origin='http://127.0.0.1:'+server.address().port;
 gateway=createAccessGateway({...app,browser:{origin,insecureLoopback:true},ancientsBrowserLab:true});
 console.log(JSON.stringify({matchId,origin}));
});
process.on('SIGTERM',()=>{app.close();process.exit(0)});
