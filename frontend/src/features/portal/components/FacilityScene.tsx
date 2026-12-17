import { useState } from 'react'
import * as Toggle from '@radix-ui/react-toggle'
import { Icon } from '../../../components/Icon'
import { ImsLink } from '../../../components/layout/ImsLink'
import { useFacility } from '../hooks/useFacility'
import { FacilityDiagram } from './FacilityDiagram'
import './facility.css'

export function FacilityScene() {
  const [full, setFull] = useState(false)
  const [missing, setMissing] = useState(false)
  const { scene, picture, layer, text, diagram, hidden } = useFacility(full)
  return (
    <section id="top" className="hero" aria-label="危废全程监管">
      <div className="scene" ref={scene}>
        <div className="panorama" ref={picture}>
          {!missing && (
            <img
              className="plant"
              src="/assets/plant.png"
              alt="山林中的集中处置设施示意图"
              width="1672"
              height="941"
              fetchPriority="high"
              onError={() => setMissing(true)}
            />
          )}
          <div
            id="scan-layer"
            ref={layer}
            className={full ? 'blueprint all' : 'blueprint'}
            aria-hidden="true"
            data-hidden={hidden}
          >
            <FacilityDiagram style={diagram} />
          </div>
        </div>
        <div className="hero-copy" ref={text}>
          <h1>危废全程监管</h1>
          <p className="hero-en" lang="en" aria-hidden="true">
            Waste Traceability
          </p>
          <p className="intro">按批次追溯危废来源、收运轨迹与处置去向。</p>
          <div className="actions">
            <ImsLink to="trace" className="primary">
              源头溯源查询
              <Icon name="search" />
            </ImsLink>
            <ImsLink to="dispatch" className="text-link">
              收运调度
              <Icon name="launch" />
            </ImsLink>
          </div>
        </div>
        <div className="hero-foot">
          <a className="browse" href="#flow">
            <span>
              <Icon name="arr" />
            </span>
            浏览业务流程
          </a>
          <Toggle.Root className="scan" pressed={full} onPressedChange={setFull} aria-controls="scan-layer">
            <Icon name="layer" />
            <span>{full ? '收起设施图层' : '查看设施图层'}</span>
          </Toggle.Root>
        </div>
      </div>
    </section>
  )
}
