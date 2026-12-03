import assert from 'node:assert/strict';
import test from 'node:test';
import { validateFood } from '../supabase/functions/_shared/food.ts';
import { barcodeFood, recentMeals, dayKey, readGuestEntries, totals, writeGuestEntries } from '../src/data.ts';
import { personalRecords, validateWorkout, type Workout } from '../src/training-data.ts';
const example={name:'  Eggs and beans  ',calories:372,protein:30,carbs:28,fat:12,eaten_at:'2026-09-29T08:00:00+02:00',source:'chat'};
test('API validates, normalizes and prevents caller-supplied ownership',()=>{
  const result=validateFood(example);
  assert.equal(result.name,'Eggs and beans');assert.equal(result.eaten_at,'2026-09-29T06:00:00.000Z');assert.equal(result.notes,null);
  assert.equal(validateFood({...example,source:undefined}).source,'manual');
  for(const patch of [{user_id:'someone-else'},{id:'override'},{calories:-1},{calories:1.5},{calories:'372'},{protein:Infinity},{fat:NaN},{carbs:100001},{name:' '},{notes:5},{notes:'a'.repeat(2001)},{source:'admin'},{eaten_at:'2026-09-29T08:00:00'},{eaten_at:'invalid'}])assert.throws(()=>validateFood({...example,...patch}));
  assert.throws(()=>validateFood(null));
  assert.throws(()=>validateFood({...example,eaten_at:'2026-02-30T08:00:00Z'}));
  assert.throws(()=>validateFood({...example,eaten_at:'2026-09-29T24:00:00Z'}));
  assert.deepEqual(totals([result,result]),{calories:744,protein:60,carbs:56,fat:24});
  assert.deepEqual(totals([]),{calories:0,protein:0,carbs:0,fat:0});
  assert.equal(dayKey(new Date(2026,8,29,23,59)),'2026-09-29');
  assert.deepEqual(barcodeFood({status:1,product:{product_name:'Skyr',serving_size:'150 g',nutriments:{'energy-kcal_serving':92,proteins_serving:16,carbohydrates_serving:6,fat_serving:.3}}},'123','2026-09-29T12:00:00Z'),{name:'Skyr',calories:92,protein:16,carbs:6,fat:.3,notes:'Barcode 123; nutrition per 150 g from Open Food Facts.',eaten_at:'2026-09-29T12:00:00Z',source:'manual'});
  assert.throws(()=>barcodeFood({status:0},'404','2026-09-29T12:00:00Z'));
});

test('workout records use completed sets only and repeat data stays editable',()=>{
  const exercises=[{name:'Bench press',sets:[{weight_kg:80,reps:8,done:true},{weight_kg:90,reps:0,done:false}]}];
  assert.equal(validateWorkout('  Push day  ','',exercises).title,'Push day');
  assert.throws(()=>validateWorkout('Push','',[{name:'Bench',sets:[{weight_kg:-1,reps:8,done:true}]}]));
  assert.throws(()=>validateWorkout(' ','',exercises));
  const workout={id:'1',user_id:'u',title:'Push day',notes:'',exercises,started_at:'2026-11-01T10:00:00Z',completed_at:'2026-11-01T11:00:00Z',spotify_track_id:null,spotify_track_name:null,spotify_artist:null,spotify_url:null} as Workout;
  assert.deepEqual(personalRecords([{...workout,completed_at:null},workout]),[{name:'Bench press',weight:80,reps:8,at:'2026-11-01T11:00:00Z'}]);
});

test('guest meals persist locally and invalid saved data is rejected',()=>{
  const storage=new Map<string,string>();
  const original=globalThis.localStorage;
  globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>{storage.set(key,value);},removeItem:key=>{storage.delete(key);},clear:()=>storage.clear(),key:index=>[...storage.keys()][index]??null,get length(){return storage.size;}} as Storage;
  try{
    const meal={...validateFood(example),id:'meal-1',user_id:'guest',created_at:'2026-09-29T06:00:00Z'};
    writeGuestEntries([meal]);
    assert.deepEqual(readGuestEntries(),[meal]);
    storage.set('calorie-tracker-guest-food','{"unexpected":true}');
    assert.throws(()=>readGuestEntries());
  }finally{globalThis.localStorage=original;}
});

test('recent meals prefer latest nutrition, deduplicate names, cap list, and leave the diary unchanged',()=>{
  const base={...validateFood(example),user_id:'guest',created_at:'2026-09-29T06:00:00Z'};
  const older={...base,id:'old',name:'Porridge',calories:200,eaten_at:'2026-09-28T08:00:00Z'};
  const newer={...base,id:'new',name:' porridge ',calories:350,eaten_at:'2026-09-30T08:00:00Z'};
  const entries=[older,newer,...Array.from({length:6},(_,i)=>({...base,id:String(i),name:'Food '+i,eaten_at:'2026-09-29T08:00:00Z'}))];
  const snapshot=structuredClone(entries);
  const recent=recentMeals(entries);
  assert.equal(recent.length,5);
  assert.equal(recent[0].id,'new');
  assert.equal(recent[0].calories,350);
  assert(!recent.some(entry=>entry.id==='old'));
  assert.deepEqual(entries,snapshot);
  assert.deepEqual(recentMeals([]),[]);
});
