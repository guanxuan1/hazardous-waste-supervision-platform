import { companyField, staffRoles, suggested } from '../registry/record-fields.js'
import { setChoices } from '../../components/operations/form.js'

export const messages = {
  key: 'messages',
  title: '协同消息',
  editors: ['企业经办人', '核查员'],
  statuses: ['已发送', '待回复', '已回复'],
  fields: [
    { key: 'name', label: '主题' },
    companyField('单位'),
    { key: 'content', label: '消息内容', type: 'textarea' },
    { key: 'reply', label: '回复', type: 'textarea', required: false },
  ],
  beforeSave(values) {
    if (values.reply) values.status = '已回复'
  },
}

export const reports = {
  key: 'reports',
  title: '报送记录',
  editors: ['企业经办人'],
  statuses: ['草稿', '待审核', '已报送'],
  fields: [
    suggested('name', '报表名称', ({ reports }) => reports.map((r) => r.name)),
    companyField('申报单位'),
    { key: 'period', label: '统计月份', type: 'month' },
    { key: 'note', label: '报送内容', type: 'textarea', required: false },
  ],
}

export const interfaces = {
  key: 'interfaces',
  title: '接口',
  editors: ['运维员'],
  statuses: ['未接入', '待联调', '停用'],
  fields: [
    { key: 'name', label: '接口名称' },
    suggested('type', '业务类型', ({ interfaces }) => interfaces.map((r) => r.type)),
    { key: 'endpoint', label: '接口地址', required: false },
    { key: 'note', label: '备注', type: 'textarea', required: false },
  ],
}

export const models = {
  key: 'models',
  title: '模型',
  // The overview drawer is read-only. Registration and review use dedicated commands.
  fields: [
    { key: 'name', label: '模型名称' },
    { key: 'type', label: '模型类型' },
    { key: 'version', label: '模型版本' },
    { key: 'purpose', label: '用途' },
    { key: 'input', label: '输入' },
    { key: 'output', label: '输出' },
    { key: 'trainingData', label: '训练数据' },
    { key: 'validationData', label: '验证数据' },
    { key: 'performance', label: '性能指标' },
    { key: 'boundary', label: '适用边界' },
    { key: 'prohibited', label: '禁用场景' },
    { key: 'monitoring', label: '监控指标' },
    { key: 'exitCriteria', label: '退出条件' },
  ],
}

export const rules = {
  key: 'rules',
  title: '规则',
  // The platform overview is read-only. #rules owns the reviewed release workflow.
  statuses: ['启用', '停用', '待配置'],
  fields: [
    { key: 'name', label: '规则名称' },
    suggested('type', '适用场景', ({ rules }) => rules.map((r) => r.type)),
    { key: 'value', label: '阈值', type: 'number', min: 0 },
    suggested('unit', '单位', ({ rules }) => ['%', '吨', 'm³', 'kg', ...rules.map((r) => r.unit)], {
      required: false,
    }),
    { key: 'version', label: '版本' },
    { key: 'flowState', label: '变更进度' },
    { key: 'validUntil', label: '有效期至' },
  ],
}

export const users = {
  key: 'users',
  title: '岗位账号',
  editors: [],
  statuses: ['启用', '停用'],
  canDelete: (row) => row.account !== 'demo00',
  fields: [
    suggested('name', '姓名', ({ people }) => people.filter((r) => r.status === '正常').map((r) => r.name)),
    { key: 'account', label: '账号' },
    { key: 'role', label: '岗位', type: 'select', options: ['演示管理员', ...staffRoles, '网格员'] },
    suggested('company', '所属机构或责任网格', ({ companies, users }) => [
      ...companies.map((r) => r.name),
      ...users.map((r) => r.company),
    ]),
  ],
  onEdit({ role, company }, row, data) {
    const sync = () => {
      const type =
        role.value === '企业经办人' ? '产废企业' : ['处置员', '驾驶员'].includes(role.value) ? '处置单位' : ''
      const options = data.companies
        .filter((c) => !type || (c.type === type && c.status === '正常'))
        .map((c) => c.name)
      if (!type) options.push(...data.users.map((r) => r.company))
      const previous = options.includes(company.value) ? company.value : ''
      setChoices(company, options, previous, !type)
    }
    role.addEventListener('change', sync)
    sync()
  },
}

export const logs = {
  key: 'logs',
  title: '日志',
  fields: [
    { key: 'time', label: '操作时间' },
    { key: 'account', label: '账号' },
    { key: 'role', label: '操作岗位' },
    { key: 'action', label: '操作' },
    { key: 'target', label: '业务编号' },
    { key: 'note', label: '操作记录' },
  ],
}
