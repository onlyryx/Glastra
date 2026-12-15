import { useId } from 'react'

/**
 * Pixel-art cherry grove, drawn from a small fixed palette so it stays crisp at any scale.
 * Decorative only; the surrounding card carries the accessible label.
 */
export function CherryScene({ className }: { className?: string }): React.JSX.Element {
  const rawId = useId().replace(/:/g, '')
  const glowId = `cherry-glow-${rawId}`
  const dirtId = `cherry-dirt-${rawId}`
  const canopyId = `cherry-canopy-${rawId}`

  return (
    <svg
      viewBox="0 0 420 300"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={glowId} cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#FFF5F8" stopOpacity="0.9" />
          <stop offset="0.7" stopColor="#FDE4EC" stopOpacity="0.35" />
          <stop offset="1" stopColor="#FDE4EC" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={canopyId} x1="0" y1="0" x2="0.25" y2="1">
          <stop stopColor="#F2B7C9" />
          <stop offset="1" stopColor="#EEA8BF" />
        </linearGradient>
        <pattern id={dirtId} width="42" height="30" patternUnits="userSpaceOnUse">
          <rect width="42" height="30" fill="#B18870" />
          <rect x="0" y="0" width="16" height="11" fill="#A97C5D" opacity="0.55" />
          <rect x="20" y="13" width="18" height="12" fill="#C0997F" opacity="0.6" />
          <rect x="4" y="20" width="10" height="7" fill="#956B54" opacity="0.45" />
          <rect x="34" y="0" width="8" height="8" fill="#C0997F" opacity="0.4" />
          <rect x="15" y="6" width="4" height="3" fill="#8C654F" opacity="0.45" />
          <rect x="29" y="24" width="5" height="4" fill="#8C654F" opacity="0.4" />
        </pattern>
      </defs>

      <ellipse cx="268" cy="128" rx="188" ry="146" fill={`url(#${glowId})`} />

      <g fill="#F7CBD8" opacity="0.5">
        <rect x="30" y="62" width="4" height="4" />
        <rect x="56" y="38" width="3" height="3" />
        <rect x="382" y="66" width="4" height="4" />
        <rect x="356" y="42" width="3" height="3" />
        <rect x="20" y="150" width="4" height="4" />
        <rect x="398" y="152" width="3" height="3" />
        <rect x="330" y="30" width="3" height="3" />
      </g>

      <g shapeRendering="crispEdges">
        <rect x="0" y="246" width="420" height="54" fill={`url(#${dirtId})`} />
        <rect x="0" y="238" width="420" height="10" fill="#789A68" />
        <rect x="0" y="246" width="420" height="4" fill="#5F7E53" opacity="0.5" />
        <rect x="0" y="236" width="48" height="4" fill="#94B184" opacity="0.55" />
        <rect x="76" y="234" width="26" height="4" fill="#94B184" opacity="0.45" />
        <rect x="236" y="235" width="42" height="4" fill="#94B184" opacity="0.4" />
        <rect x="354" y="234" width="30" height="4" fill="#94B184" opacity="0.5" />
        <rect x="0" y="260" width="420" height="8" fill="#956B54" opacity="0.25" />
        <rect x="0" y="284" width="420" height="16" fill="#8C654F" opacity="0.22" />
      </g>

      <ellipse cx="218" cy="250" rx="148" ry="13" fill="#5D3F30" opacity="0.12" />

      <g shapeRendering="crispEdges">
        <rect x="186" y="118" width="38" height="134" fill="#956B54" />
        <rect x="208" y="118" width="16" height="134" fill="#78533F" />
        <rect x="186" y="118" width="7" height="132" fill="#B18870" />
        <rect x="170" y="238" width="34" height="14" fill="#78533F" />
        <rect x="204" y="240" width="36" height="12" fill="#78533F" />
        <rect x="178" y="238" width="10" height="10" fill="#956B54" />

        <rect x="150" y="136" width="42" height="13" fill="#956B54" />
        <rect x="126" y="124" width="30" height="11" fill="#956B54" />
        <rect x="110" y="114" width="20" height="8" fill="#78533F" />
        <rect x="150" y="147" width="34" height="5" fill="#78533F" />
        <rect x="126" y="135" width="24" height="4" fill="#78533F" />

        <rect x="220" y="128" width="46" height="12" fill="#956B54" />
        <rect x="260" y="116" width="30" height="10" fill="#956B54" />
        <rect x="284" y="108" width="18" height="7" fill="#78533F" />
        <rect x="220" y="138" width="38" height="4" fill="#78533F" />
        <rect x="260" y="126" width="24" height="3" fill="#78533F" />
      </g>

      <g shapeRendering="crispEdges">
        <rect x="66" y="88" width="288" height="52" fill="#E7A7BC" />
        <rect x="92" y="72" width="236" height="20" fill="#E7A7BC" />
        <rect x="58" y="108" width="304" height="38" fill="#E7A7BC" />
        <rect x="86" y="140" width="250" height="22" fill="#E7A7BC" />
        <rect x="122" y="158" width="178" height="16" fill="#E7A7BC" />

        <rect x="80" y="80" width="260" height="56" fill={`url(#${canopyId})`} />
        <rect x="106" y="64" width="208" height="22" fill="#F2B7C9" />
        <rect x="70" y="100" width="280" height="42" fill="#F2B7C9" />
        <rect x="94" y="134" width="232" height="28" fill="#F2B7C9" />
        <rect x="128" y="156" width="164" height="16" fill="#F2B7C9" />
        <rect x="46" y="112" width="42" height="34" fill="#F2B7C9" />
        <rect x="332" y="108" width="46" height="38" fill="#F2B7C9" />
        <rect x="142" y="46" width="136" height="22" fill="#F2B7C9" />

        <rect x="100" y="70" width="116" height="14" fill="#F9D6E2" />
        <rect x="150" y="52" width="92" height="12" fill="#F9D6E2" />
        <rect x="76" y="110" width="52" height="14" fill="#F9D6E2" />
        <rect x="236" y="80" width="86" height="14" fill="#F9D6E2" />
        <rect x="336" y="116" width="32" height="16" fill="#F9D6E2" />

        <rect x="92" y="136" width="44" height="14" fill="#D98FA9" />
        <rect x="272" y="134" width="48" height="14" fill="#D98FA9" />
        <rect x="158" y="168" width="44" height="10" fill="#D98FA9" />
        <rect x="320" y="90" width="24" height="12" fill="#D98FA9" />

        <g fill="#FCE6EC">
          <rect x="120" y="94" width="8" height="8" />
          <rect x="180" y="86" width="8" height="8" />
          <rect x="240" y="96" width="8" height="8" />
          <rect x="300" y="110" width="8" height="8" />
          <rect x="90" y="122" width="8" height="8" />
          <rect x="160" y="126" width="8" height="8" />
          <rect x="220" y="142" width="8" height="8" />
          <rect x="282" y="150" width="8" height="8" />
          <rect x="130" y="150" width="8" height="8" />
          <rect x="308" y="136" width="8" height="8" />
          <rect x="200" y="70" width="8" height="8" />
          <rect x="258" y="72" width="8" height="8" />
          <rect x="344" y="126" width="8" height="8" />
          <rect x="60" y="128" width="8" height="8" />
        </g>

        <g fill="#E990AD">
          <rect x="96" y="176" width="10" height="16" />
          <rect x="112" y="172" width="6" height="10" />
          <rect x="286" y="174" width="10" height="18" />
          <rect x="306" y="178" width="6" height="8" />
          <rect x="148" y="176" width="6" height="8" />
          <rect x="96" y="176" width="4" height="4" fill="#D96C92" />
          <rect x="286" y="174" width="4" height="4" fill="#D96C92" />
        </g>
      </g>

      <g shapeRendering="crispEdges">
        <rect x="292" y="252" width="70" height="6" fill="#4A6342" opacity="0.2" />
        <rect x="304" y="246" width="16" height="14" fill="#5F7E53" />
        <rect x="332" y="246" width="16" height="14" fill="#5F7E53" />
        <rect x="302" y="214" width="48" height="36" fill="#789A68" />
        <rect x="338" y="214" width="12" height="36" fill="#5F7E53" />
        <rect x="296" y="178" width="60" height="48" fill="#86A875" />
        <rect x="296" y="178" width="60" height="7" fill="#94B184" />
        <rect x="296" y="218" width="60" height="8" fill="#789A68" />
        <g fill="#2F422B">
          <rect x="306" y="190" width="12" height="12" />
          <rect x="334" y="190" width="12" height="12" />
          <rect x="320" y="202" width="12" height="9" />
          <rect x="306" y="211" width="12" height="15" />
          <rect x="334" y="211" width="12" height="15" />
        </g>
        <rect x="306" y="190" width="4" height="3" fill="#A5BE95" opacity="0.55" />
        <rect x="334" y="190" width="4" height="3" fill="#A5BE95" opacity="0.55" />
      </g>

      <g shapeRendering="crispEdges">
        <rect x="52" y="230" width="4" height="10" fill="#5F7E53" />
        <rect x="48" y="226" width="4" height="4" fill="#F4B6C9" />
        <rect x="56" y="226" width="4" height="4" fill="#F9D6E2" />
        <rect x="52" y="222" width="4" height="4" fill="#E990AD" />

        <rect x="360" y="232" width="3" height="8" fill="#5F7E53" />
        <rect x="357" y="228" width="3" height="3" fill="#F9D6E2" />
        <rect x="363" y="228" width="3" height="3" fill="#F4B6C9" />

        <rect x="248" y="236" width="14" height="4" fill="#5F7E53" />
        <rect x="254" y="230" width="3" height="6" fill="#4A6342" />
        <rect x="234" y="238" width="10" height="3" fill="#94B184" />
        <rect x="270" y="240" width="12" height="3" fill="#94B184" />
        <rect x="148" y="236" width="16" height="4" fill="#94B184" />
        <rect x="154" y="230" width="3" height="6" fill="#5F7E53" />
      </g>

      <g shapeRendering="crispEdges">
        <g className="petal-drift" style={{ animationDelay: '-1.5s', animationDuration: '8s' }}>
          <rect x="72" y="176" width="5" height="5" fill="#F4B6C9" />
          <rect x="76" y="180" width="3" height="3" fill="#F9D6E2" />
        </g>
        <g className="petal-drift" style={{ animationDelay: '-4.2s', animationDuration: '9.5s' }}>
          <rect x="332" y="188" width="5" height="5" fill="#E990AD" />
        </g>
        <g className="petal-drift" style={{ animationDelay: '-6s', animationDuration: '10s' }}>
          <rect x="258" y="186" width="4" height="4" fill="#F4B6C9" />
          <rect x="262" y="182" width="3" height="3" fill="#F9D6E2" />
        </g>
        <g className="petal-drift" style={{ animationDelay: '-2.4s', animationDuration: '11s' }}>
          <rect x="396" y="196" width="4" height="4" fill="#E990AD" opacity="0.8" />
        </g>
        <g className="petal-drift" style={{ animationDelay: '-7.5s', animationDuration: '9s' }}>
          <rect x="118" y="202" width="4" height="4" fill="#F4B6C9" opacity="0.8" />
        </g>
      </g>
    </svg>
  )
}

/** A small pixel garden plot used by the empty instances page. */
export function SaplingPlot({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 320 220"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      aria-hidden="true"
    >
      <ellipse cx="160" cy="196" rx="112" ry="12" fill="#5D3F30" opacity="0.1" />
      <g shapeRendering="crispEdges">
        <rect x="44" y="72" width="6" height="86" fill="#956B54" />
        <rect x="110" y="72" width="6" height="86" fill="#956B54" />
        <rect x="176" y="72" width="6" height="86" fill="#956B54" />
        <rect x="242" y="72" width="6" height="86" fill="#956B54" />
        <rect x="266" y="72" width="6" height="86" fill="#956B54" />
        <rect x="44" y="86" width="228" height="6" fill="#B18870" />
        <rect x="44" y="116" width="228" height="6" fill="#B18870" />
        <rect x="44" y="86" width="228" height="2" fill="#C9A58E" />
        <rect x="44" y="116" width="228" height="2" fill="#C9A58E" />
        <rect x="44" y="76" width="228" height="3" fill="#78533F" opacity="0.6" />

        <rect x="34" y="150" width="252" height="10" fill="#789A68" />
        <rect x="46" y="160" width="228" height="42" fill="#B18870" />
        <rect x="46" y="160" width="228" height="5" fill="#5F7E53" opacity="0.45" />
        <rect x="58" y="170" width="38" height="10" fill="#A97C5D" opacity="0.6" />
        <rect x="136" y="180" width="46" height="12" fill="#C0997F" opacity="0.55" />
        <rect x="214" y="168" width="36" height="10" fill="#A97C5D" opacity="0.5" />
        <rect x="34" y="150" width="16" height="6" fill="#94B184" />
        <rect x="268" y="150" width="18" height="6" fill="#94B184" />
        <rect x="30" y="156" width="8" height="4" fill="#5F7E53" />
        <rect x="282" y="156" width="8" height="4" fill="#5F7E53" />

        <rect x="152" y="118" width="10" height="34" fill="#78533F" />
        <rect x="152" y="118" width="4" height="34" fill="#956B54" />
        <rect x="138" y="102" width="20" height="7" fill="#78533F" />
        <rect x="156" y="110" width="18" height="6" fill="#78533F" />
        <rect x="126" y="86" width="18" height="18" fill="#F2B7C9" />
        <rect x="140" y="74" width="20" height="28" fill="#F4B6C9" />
        <rect x="158" y="88" width="18" height="22" fill="#E990AD" />
        <rect x="168" y="108" width="12" height="12" fill="#F2B7C9" />
        <rect x="130" y="80" width="10" height="8" fill="#F9D6E2" />
        <rect x="146" y="70" width="10" height="8" fill="#FCE6EC" />
        <rect x="160" y="84" width="8" height="8" fill="#F9D6E2" />
        <rect x="118" y="104" width="10" height="8" fill="#D98FA9" />
        <rect x="172" y="118" width="8" height="6" fill="#D98FA9" />

        <rect x="104" y="126" width="48" height="8" fill="#B18870" />
        <rect x="110" y="134" width="36" height="4" fill="#956B54" />
        <rect x="116" y="138" width="6" height="12" fill="#956B54" />
        <rect x="140" y="138" width="6" height="12" fill="#956B54" />
        <rect x="126" y="130" width="10" height="2" fill="#E990AD" />

        <rect x="206" y="130" width="30" height="5" fill="#956B54" />
        <rect x="218" y="135" width="5" height="16" fill="#78533F" />
        <rect x="210" y="122" width="4" height="8" fill="#5F7E53" />
        <rect x="206" y="118" width="4" height="4" fill="#F4B6C9" />

        <rect x="62" y="132" width="14" height="10" fill="#789A68" />
        <rect x="66" y="126" width="6" height="6" fill="#94B184" />
        <rect x="258" y="134" width="12" height="8" fill="#94B184" />
        <rect x="262" y="128" width="4" height="6" fill="#5F7E53" />
      </g>

      <g shapeRendering="crispEdges">
        <g className="petal-drift" style={{ animationDelay: '-2s', animationDuration: '9s' }}>
          <rect x="186" y="62" width="5" height="5" fill="#F4B6C9" />
        </g>
        <g className="petal-drift" style={{ animationDelay: '-5s', animationDuration: '11s' }}>
          <rect x="92" y="88" width="4" height="4" fill="#E990AD" opacity="0.8" />
        </g>
        <g className="petal-drift" style={{ animationDelay: '-7s', animationDuration: '10s' }}>
          <rect x="242" y="92" width="4" height="4" fill="#F9D6E2" />
        </g>
      </g>
    </svg>
  )
}
