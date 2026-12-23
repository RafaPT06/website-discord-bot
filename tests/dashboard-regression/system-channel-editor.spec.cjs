const { test, expect } = require('@playwright/test');

test('System destination editor saves one setting, preserves other edits, and displays permission errors', async ({ page }) => {
  const id='111111111111111111', ch='222222222222222222', other='333333333333333333';
  const server={id,name:'Settings fixture',memberCount:10,manageable:true,channels:[{id:ch,name:'general',type:0},{id:other,name:'alerts',type:0}]};
  const calls=[],errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='http://127.0.0.1:4173')return route.abort();
    if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/'))return route.fulfill({status:503,json:{error:'Offline fixture'}});
    return route.continue();
  });
  await page.route('**/api/me',route=>route.fulfill({json:{authenticated:true,user:{id:'999999999999999999',username:'Tester'}}}));
  await page.route(/\/api\/dashboard\/guilds(?:\?.*)?$/,route=>route.fulfill({json:{ok:true,installed:[server],available:[]}}));
  await page.route('**/api/dashboard/servers/'+id,route=>route.fulfill({json:{ok:true,server}}));
  const destinations=[
    {key:'deploy',state:'enabled',channelId:ch},{key:'roblox',state:'not_configured',channelId:null},{key:'errors',state:'not_configured',channelId:null},{key:'feed',state:'enabled',channelId:ch,level:2}
  ];
  await page.route('**/api/dashboard/servers/'+id+'/panel-diagnostics',route=>route.fulfill({json:{ok:true,guildId:id,permissions:[],destinations}}));
  await page.route('**/api/dashboard/servers/'+id+'/system-destinations/*',route=>{
    const key=new URL(route.request().url()).pathname.split('/').pop();
    const body=route.request().postDataJSON();calls.push({key,body,method:route.request().method()});
    if(key==='roblox')return route.fulfill({status:403,json:{error:'Your Discord permissions do not allow this change.'}});
    const destination=key==='feed-level'
      ? {key:'feed',state:'enabled',channelId:ch,level:body.level}
      : {key,state:body.channelId?'enabled':'not_configured',channelId:body.channelId};
    destinations[destinations.findIndex(item=>item.key===destination.key)]=destination;
    return route.fulfill({json:{ok:true,guildId:id,auditRecorded:true,destination}});
  });
  await page.goto('/dashboard/server/'+id+'#overview');
  await page.getByRole('button',{name:'Run diagnostics'}).click();
  const editor=page.locator('[data-system-editor]');
  await expect(editor).toBeVisible();
  expect(calls).toEqual([]);
  const row=key=>editor.locator('[data-system-setting="'+key+'"]');
  async function choose(key,value,select='[data-system-channel]'){
    await row(key).locator(select).evaluate((el,val)=>{el.value=val;el.dispatchEvent(new Event('change',{bubbles:true}));},value);
  }
  await choose('roblox',other);
  await choose('deploy',other);
  await row('deploy').getByRole('button',{name:'Save channel'}).click();
  await expect(row('deploy').locator('[data-system-feedback]')).toHaveText('Saved.');
  await expect(page.locator('[data-panel-row="deploy"]')).toContainText('#alerts');
  await expect(row('roblox').locator('[data-system-channel]')).toHaveValue(other);
  await row('roblox').getByRole('button',{name:'Save channel'}).click();
  await expect(row('roblox').locator('[data-system-feedback]')).toContainText('permissions do not allow');
  await page.getByRole('button',{name:'Run again'}).click();
  await expect(row('roblox').locator('[data-system-channel]')).toHaveValue(other);
  await expect(row('roblox').locator('[data-system-feedback]')).toContainText('Unsaved selection restored');
  await choose('feed','3','[data-system-feed-level]');
  await row('feed').getByRole('button',{name:'Save level'}).click();
  await expect(page.locator('[data-panel-row="feed"]')).toContainText('Level 3');
  await choose('deploy','');
  await row('deploy').getByRole('button',{name:'Save channel'}).click();
  await expect(page.locator('[data-panel-row="deploy"]')).toContainText('Not configured');
  expect(calls).toEqual([
    {key:'deploy',body:{channelId:other},method:'PUT'},
    {key:'roblox',body:{channelId:other},method:'PUT'},
    {key:'feed-level',body:{level:3},method:'PUT'},
    {key:'deploy',body:{channelId:null},method:'PUT'}
  ]);
  expect(await editor.evaluate(el=>el.scrollWidth>el.clientWidth+2)).toBe(false);
  expect(errors).toEqual([]);
});
