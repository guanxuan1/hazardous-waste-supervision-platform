import { expect, test } from 'vitest'
import { dispatchMetrics } from './dispatchStats'
import { routeChoices, compareRoutes, fillOptions } from '../shared/water/dispatchRoutes.js'

const day='2026-12-17'
const row={kind:'pickup',company:'企业',destination:'中心',waterType:'清洗废水',workDay:day,workSlot:'08:00–10:00',amount:2}
const vehicle={plate:'模拟A',driver:'甲',capacity:5,volume:4,status:'在线',expiry:'2027-01-01'}
const data={vehicles:[vehicle],companies:[
  {name:'企业',longitude:113.78,latitude:23.01},
  {name:'中心',longitude:113.80,latitude:23.03},
]}

test('只安排能到达的站序，方案分别按里程、用时及评分排序',()=>{
  const previous={...row,workSlot:'10:00–11:00'}
  const choices=routeChoices(data,vehicle,[previous],row)
  expect(choices.map(c=>c.insertAt)).toEqual([1])
  expect(choices[0].km).toBeGreaterThan(0)
  expect(routeChoices(data,{...vehicle,roadBlocked:true},[],row)).toEqual([])
  expect(routeChoices(data,{...vehicle,availableTo:'08:05'},[],row)).toEqual([])
  const all=[{km:null,time:5},{km:5,time:20,score:9},{km:7,time:12,score:4},{km:8,time:16,score:11}]
  expect([...all].sort(compareRoutes('里程优先'))[0].km).toBe(5)
  expect([...all].sort(compareRoutes('用时优先'))[0].km).toBe(7)
  expect([...all].sort(compareRoutes('综合评分'))[0].km).toBe(8)
})

test('补位只释放取消站的预占，已收站按实测核载并独立核对罐容',()=>{
  const old={...row,id:'A',tripNo:'CC',plate:vehicle.plate}
  const completed={...old,id:'B',collected:3,estimatedVolume:2.6,volumeChecked:true,volumeSource:'刻度记录'}
  const fit={...row,id:'C',status:'待调度'}
  const records=[fit,{...fit,id:'D',amount:2.01},{...fit,id:'E',adjustmentType:'终止'},{...fit,id:'F',waterType:'漂洗废水'}]
  const options=overrides=>fillOptions({...data,dossiers:[old,{...completed,...overrides},...records]},old)
  expect(options({}).map(o=>[o.value,o.remaining])).toEqual([['C',1.4]])
  expect(options({estimatedVolume:4})).toEqual([])
  expect(options({volumeSource:''})).toEqual([])
})

test('只统计到期的最终有效任务，改派按单和按次分别去重，取消与补位独立归期',()=>{
  const base={...row,status:'待转移',tripNo:'CC',arrivedAt:day+' 09:59:00'}
  const moved={id:'T1',type:'改派',day,at:day+' 08:35:00',arrival:base.arrivedAt}
  const adjustmentHistory=[moved,moved,{...moved,id:'T2'},{...moved,id:'T3',day:'2026-11-01'},
    {...moved,id:'T4',type:'取消本次'},{...moved,id:'T5',type:'补位',tripNo:'CC'},{...moved,id:'T6',type:'补位',tripNo:'CC'}]
  const rows=[{...base,id:'A'},{...base,id:'B',arrivedAt:null,adjustmentHistory},
    {...base,id:'C',workSlot:'10:00–15:00'},{...base,id:'D',status:'待调度'},{...base,id:'E',status:'已终止'}]
  const filter={rows,month:'2026-12',today:day,query:'',asOf:day+' 11:00:00'}
  expect(dispatchMetrics(filter)).toMatchObject({due:2,punctual:1,rate:'50%',moved:1,moves:2,cancelled:1,added:1})
  expect(dispatchMetrics({...filter,query:'不存在'})).toMatchObject({rate:'—',moved:0,average:'—'})
})

test('按到厂时间归期，同车只计一次，缺失或倒置的离站时间单列',()=>{
  const base={...row,factoryAt:day+' 15:00:00',toFactoryAt:day+' 14:20:00',tripNo:'CC'}
  const rows=[{...base,id:'A'},{...base,id:'B'},{...base,id:'C',tripNo:'CC2',toFactoryAt:day+' 15:01:00'},
    {...base,id:'D',tripNo:'CC3',toFactoryAt:null},{...base,id:'E',tripNo:'CC4',toFactoryAt:day+' 14:30:00'}]
  expect(dispatchMetrics({rows,month:'2026-12',today:day,query:''})).toMatchObject({average:'35 分钟',invalid:2})
})
