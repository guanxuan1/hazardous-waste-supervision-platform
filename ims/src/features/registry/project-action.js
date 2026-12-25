import { labFields } from './archive-profile.js'

export function editProject(c, r) {
  const prev = r.project ?? {}
  const field = (key, label, options) => ({
    key,
    label,
    type: options ? 'select' : 'text',
    options,
    required: true,
    value: prev[key] ?? '',
  })
  const choices = (key, label, options) => ({
    ...field(key, label, options),
    allowOther: true,
  })
  c.form(
    '改造档案 · ' + r.site,
    [
      field('experiment', '实验类型', ['配方研发', '理化检验', '微生物', '稳定性试验', '中试', '其他']),
      field('commissioned', '投用情况', ['未投用', '试运行', '已投用', '停用']),
      choices('pipeline', '收集管路', ['专用管路', '分区管路', '无固定管路']),
      choices(
        'packaging',
        '包装方式',
        c.data.wastes.map((item) => item.package),
      ),
      field('rhythm', '初始收集节奏', ['每周', '每两周', '按暂存阈值']),
      choices('manager', '项目负责人（演示）', [
        ...c.data.people.filter((p) => p.status === '正常' && p.company === r.company).map((p) => p.name),
        ...c.data.users.filter((u) => u.status === '启用' && u.company === r.company).map((u) => u.name),
      ]),
      ...(c.feature === 'registry'
        ? labFields.map(f => ({ ...f, value: f.key === 'beforeState' ? prev.afterState || '' : '' }))
        : []),
      { key: 'note', label: '改造内容与变更依据', type: 'textarea', required: true },
    ],
    (values) => c.act('save', 'dossiers', '', { kind: 'project', source: r.id, ...values }),
    '保存新版本',
  )
}
