// The receipt belongs to the full net weight of the latest intake.
export function disposalFields(r) {
  return [
    {
      key: 'disposed',
      label: '本次处置净重（吨）',
      type: 'number',
      value: r.received,
      min: r.received,
      max: r.received,
      step: 'any',
      required: true,
      hint: '按本批签收净重全量处置',
    },
    {
      key: 'method',
      label: '实际处置方式',
      type: 'select',
      options: ['资源化利用', '物化处理', '焚烧处置', '安全填埋'],
      required: true,
    },
    {
      key: 'receipt',
      label: '处置回执编号',
      placeholder: '按原始凭证录入唯一编号',
      required: true,
      full: true,
      maxlength: 60,
      hint: `${r.destination} · ${r.waste} · ${r.manifest || '暂未关联联单'}`,
    },
  ]
}
