import test from 'node:test';
import assert from 'node:assert/strict';
import {runScheduledHealth} from './health-dispatch.mjs';
test('health dispatch disabled by default',async()=>assert.deepEqual(await runScheduledHealth({},0),{disabled:true}));
test('health dispatch uses internal binding and scheduled timestamp',async()=>{let time;assert.deepEqual(await runScheduledHealth({NORDL_HEALTH_ENABLED:'1',NEXUS_HEALTH:{run:async t=>{time=t;return {persisted:2}}}},123),{persisted:2});assert.equal(time,123)});
test('health dispatch reports missing binding and RPC failure',async()=>{await assert.rejects(runScheduledHealth({NORDL_HEALTH_ENABLED:'1'},123));await assert.rejects(runScheduledHealth({NORDL_HEALTH_ENABLED:'1',NEXUS_HEALTH:{run:async()=>{throw Error('failure')}}},123))});
