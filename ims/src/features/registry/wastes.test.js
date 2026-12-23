import {test,expect,vi} from 'vitest'
vi.mock('./record-table.js',()=>({recordTable:(_,record,view)=>({record,view})}))
import page from './pages/WastesPage.js'
import {formFields} from './record-fields.js'
test('废水类别在新增、编辑和筛选中一致',()=>{
 const defaults=['有机废水','酸碱废水','重金属类废水','含油废水','其他']
 for(const wastes of [[],[{category:'旧类别'},{category:'有机废水'}]]){
 const data={wastes}
 const {record,view}=page({data})
 const expected=wastes.length?[...defaults,'旧类别']:defaults
 expect(view.filters[0][2].values).toEqual(expected)
 for(const row of [{},...wastes]){
 const field=formFields(record,row,data).find(f=>f.key==='category')
 expect(field.options).toEqual(expected)
 expect(field.value).toBe(row.category??'')
 }
 }
})
