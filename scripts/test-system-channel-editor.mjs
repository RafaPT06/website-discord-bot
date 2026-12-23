import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { normalizePanelDiagnostics, renderPanelDiagnosticsResults } from '../public/js/components/panelDiagnostics.js';
import { getPanelDiagnostics, updateSystemDestination } from '../public/js/api.js';
import { demoServerById } from '../public/js/demoData.js';

globalThis.window = { location: { pathname: '/demo/server/demo-souless' } };
let fetches=0;
globalThis.fetch=()=>{fetches++;throw new Error('Demo must not contact live API');};
const demo = demoServerById('demo-souless');
const data = await getPanelDiagnostics(demo.id);
const model = normalizePanelDiagnostics(demo,data);
const rendered = renderPanelDiagnosticsResults(model,demo);
assert.match(rendered,/Manage system channels/);
assert.match(rendered,/Demo preview only/);
assert.match(rendered,/data-system-save="deploy" disabled/);
assert.match(rendered,/data-system-save="feed-level" disabled/);
await assert.rejects(() => updateSystemDestination(demo.id,'feed',{channelId:null}),/read-only/);
assert.equal(fetches,0);
const id='111111111111111111', ch='222222222222222222', actor='333333333333333333';
const server={id, channels:[{id:ch,name:'general',type:0},{id:'444444444444444444',name:'announcements',type:5}]};
const live=normalizePanelDiagnostics(server,{ok:true,guildId:id,destinations:[{key:'deploy',state:'enabled',channelId:ch},{key:'feed',state:'enabled',channelId:ch,level:2}]});
const html=renderPanelDiagnosticsResults(live,server);
assert.match(html,/data-system-save="deploy">Save channel/);
assert.match(html,/data-system-save="errors" disabled/);
assert.match(html,/data-system-save="feed-level">Save level/);
assert.doesNotMatch(html.split('data-system-setting="feed"')[1],/#announcements/);

const requireAuth=()=>{},requireDashboardServerAccess=()=>{};
let handler,upstream,requestPath,requestBody,upstreamError;
const router=new Proxy({}, {get:_=>(path,...handlers)=>{
  if(path==='/dashboard/servers/:guildId/system-destinations/:key'){
    assert.equal(handlers[0],requireAuth);assert.equal(handlers[1],requireDashboardServerAccess);handler=handlers[2];
  }
}});
const mod={exports:{}};
vm.runInNewContext(readFileSync(new URL('../server/routes/dashboardReliability.js',import.meta.url),'utf8'),{
  module:mod,require(name){
    if(name==='express')return {Router:()=>router};
    if(name==='../middleware/access')return {requireAuth,requireDashboardServerAccess};
    if(name==='../api/botApi')return {requestBotApi:async(path,opts)=>{requestPath=path;requestBody=JSON.parse(opts.body);assert.equal(opts.method,'PUT');if(upstreamError)throw upstreamError;return upstream;}};
    if(name==='../services/discordProfile')return {};
    throw new Error('unexpected '+name);
  }
});
assert.equal(typeof handler,'function');
async function call(key,body,userId=actor){
  let status=200,output,cache;
  const res={set(k,v){if(k==='Cache-Control')cache=v;},status(n){status=n;return this;},json(v){output=JSON.parse(JSON.stringify(v));}};
  requestPath=null;requestBody=null;
  await handler({guildId:id,params:{key},body,sessionData:{user:{id:userId}}},res);
  assert.equal(cache,'no-store');return {status,output};
}
upstream={ok:true,guildId:id,destination:{key:'deploy',state:'enabled',channelId:ch,message:'SECRET'},auditRecorded:true,actorId:'PRIVATE'};
let r=await call('deploy',{channelId:ch,actorId:'FORGED',permissions:'ADMIN'});
assert.equal(r.status,200);
assert.equal(requestPath,'/api/guilds/'+id+'/system-destinations/deploy');
assert.deepEqual(requestBody,{channelId:ch,actorId:actor});
assert.deepEqual(r.output.destination,{key:'deploy',state:'enabled',channelId:ch});
assert.doesNotMatch(JSON.stringify(r.output),/SECRET|PRIVATE|actorId/);
r=await call('backups',{channelId:ch});assert.equal(r.status,400);assert.equal(requestPath,null);
r=await call('deploy',{channelId:ch,demo:true});assert.equal(r.status,400);assert.equal(requestPath,null);
r=await call('deploy',{channelId:'invalid'});assert.equal(r.status,400);
r=await call('deploy',{});assert.equal(r.status,400);
r=await call('deploy',{channelId:ch},'bad');assert.equal(r.status,403);
r=await call('feed-level',{level:'2'});assert.equal(r.status,400);
upstream={...upstream,guildId:'other'};
r=await call('deploy',{channelId:ch});assert.equal(r.status,503);
upstream={ok:true,guildId:id,destination:{key:'feed',state:'enabled',channelId:ch,level:3},auditRecorded:false};
r=await call('feed-level',{level:3});assert.equal(r.status,200);assert.deepEqual(requestBody,{level:3,actorId:actor});
assert.equal(r.output.auditRecorded,false);assert.equal(r.output.destination.level,3);
upstreamError=Object.assign(new Error('SECRET'),{statusCode:403});
r=await call('deploy',{channelId:null});assert.equal(r.status,403);assert.doesNotMatch(JSON.stringify(r.output),/SECRET/);
console.log('System channel editor and proxy permission regression tests passed');
