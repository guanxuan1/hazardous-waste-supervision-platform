import { Icon } from '../../../components/Icon'
import { ImsLink } from '../../../components/layout/ImsLink'
import { modules, numberLabel } from '../content/catalog'

export function ModuleIndex() {
  return (
    <section id="modules" aria-labelledby="modules-heading">
      <header className="module-caption" data-enter>
        <p className="eyebrow">
          功能导航 <i /> <span lang="en">Modules</span>
        </p>
        <h2 id="modules-heading">业务模块</h2>
        <ImsLink to="home" className="text-link">
          进入监管工作台
          <Icon name="launch" />
        </ImsLink>
      </header>
      <nav aria-label="七个业务模块" className="modules-list">
        {modules.map((item, i) => (
          <ImsLink key={item.route} to={item.route}>
            <span className="index">{numberLabel(i)}</span>
            <h3>{item.name}</h3>
            <span className="module-detail">{item.detail}</span>
            <Icon name="launch" />
          </ImsLink>
        ))}
      </nav>
    </section>
  )
}
