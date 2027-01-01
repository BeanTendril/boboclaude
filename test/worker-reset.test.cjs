const test = require('node:test');
const assert = require('node:assert/strict');
const { createSchedHub } = require('../src/schedhub');
test('one switch resumes only interrupted workers; persists, cancels and waits for quota', async () => {
  const handlers = {}, started = [], now = Date.now(), at = now - 3600000;
  let low = true;
  const worker = { key:'w', accountId:'a', stateAt:at, state:'waiting', where:'pc', app:true, note:'Its account reached the usage limit.' };
  const tasks = [worker, {...worker,key:'x',note:'The app was closed while it worked. Click "Go on", or write to it.'},
    {...worker,key:'question',question:'Pick one'}, {...worker,key:'queued',state:'queued'}, {...worker,key:'manual',note:'You stopped it.'}];
  const p = {limited:{w:{account:'a', at, real:at, noRoom:true, ran:true}},usage:{a:{windows:[{label:'5-hour',used:100,resetsAt:now-600000}]}}};
  const make = () => createSchedHub({prefs:()=>p,handle:(k,f)=>handlers[k]=f,projectOf:k=>k==='lead'?{tasks}:null,
    workerLow:()=>low,save(){},pushSessions(){},log(){},getAcct:id=>({id,engine:'claude'}),runs:new Map(),renamed:new Map(),
    sessions:()=>tasks,busyElsewhere:()=>false,lastTalk:()=>0,startRun:k=>{started.push(k);delete p.limited[k];return {};},roomiest:()=>null});
  let h=make();
  assert.equal(h.contView('lead').workers,2);
  const set = on => handlers['continue-at-reset'](null,'lead',on);
  set(true); h=make(); assert.ok(h.contView('lead').on);
  set(false); assert.ok(!p.limited.x && !p.limited.w.cont);
  set(true); await h.tick(); assert.deepEqual(started,[]);
  low=false; await h.tick(); assert.deepEqual(started,['w','x']);
  assert.ok(!p.limited.lead);
});
