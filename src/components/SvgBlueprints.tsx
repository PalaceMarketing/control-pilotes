import type { PlantillaSvgPlano } from '../types/database';

interface SvgBlueprintProps {
  template: PlantillaSvgPlano;
}

/**
 * Planos técnicos SVG de replanteo de pilotes con grilla estructural,
 * ejes alfanuméricos, líneas de cota, vigas de encadenado y rótulo técnico.
 * ViewBox fijo 1000x720 para calibración exacta contra coordenadas porcentuales (pos_x, pos_y).
 */
export function SvgBlueprint({ template }: SvgBlueprintProps) {
  if (template === 'nave_industrial') {
    return <SvgNaveIndustrial />;
  }
  return <SvgTorreSur />;
}

function SvgTorreSur() {
  const ejesX = [
    { label: 'A', x: 230 },
    { label: 'B', x: 500 },
    { label: 'C', x: 770 },
  ];
  const lineasY = [
    { label: '1', y: 160 },
    { label: '2', y: 300 },
    { label: '3', y: 440 },
    { label: '4', y: 580 },
  ];

  return (
    <svg
      viewBox="0 0 1000 720"
      className="w-full h-full block select-none bg-white"
      role="img"
      aria-label="Plano técnico de replanteo de pilotes — Edificio Torre Sur"
    >
      {/* Marco de lámina técnica */}
      <rect x="14" y="14" width="972" height="692" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
      <rect x="20" y="20" width="960" height="680" fill="none" stroke="#94A3B8" strokeWidth="0.8" />

      {/* Zona de lote / excavación subsuelo */}
      <rect
        x="165"
        y="120"
        width="670"
        height="505"
        fill="#F8FAFC"
        stroke="#475569"
        strokeWidth="1.6"
        strokeDasharray="10 4"
      />

      {/* Textos de linderos */}
      <text
        x="500"
        y="108"
        textAnchor="middle"
        fill="#475569"
        fontSize="11"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
        letterSpacing="1.6"
      >
        LÍNEA MUNICIPAL — AV. HIPÓLITO YRIGOYEN
      </text>
      <text
        x="148"
        y="375"
        textAnchor="middle"
        fill="#64748B"
        fontSize="10"
        fontWeight="600"
        fontFamily="JetBrains Mono, monospace"
        transform="rotate(-90 148 375)"
        letterSpacing="1.2"
      >
        EJE MEDIANERO OESTE
      </text>
      <text
        x="852"
        y="375"
        textAnchor="middle"
        fill="#64748B"
        fontSize="10"
        fontWeight="600"
        fontFamily="JetBrains Mono, monospace"
        transform="rotate(90 852 375)"
        letterSpacing="1.2"
      >
        EJE MEDIANERO ESTE
      </text>

      {/* Vigas de encadenado (doble línea estructural) */}
      <g stroke="#CBD5E1" strokeWidth="10" strokeLinecap="square" opacity="0.65">
        {lineasY.map((ly) => (
          <line key={`vh-${ly.label}`} x1="230" y1={ly.y} x2="770" y2={ly.y} />
        ))}
        {ejesX.map((ex) => (
          <line key={`vv-${ex.label}`} x1={ex.x} y1="160" x2={ex.x} y2="580" />
        ))}
      </g>
      <g stroke="#94A3B8" strokeWidth="1" fill="none">
        {lineasY.map((ly) => (
          <g key={`vhb-${ly.label}`}>
            <line x1="230" y1={ly.y - 5} x2="770" y2={ly.y - 5} />
            <line x1="230" y1={ly.y + 5} x2="770" y2={ly.y + 5} />
          </g>
        ))}
        {ejesX.map((ex) => (
          <g key={`vvb-${ex.label}`}>
            <line x1={ex.x - 5} y1="160" x2={ex.x - 5} y2="580" />
            <line x1={ex.x + 5} y1="160" x2={ex.x + 5} y2="580" />
          </g>
        ))}
      </g>

      {/* Núcleo de ascensor y caja de escalera central */}
      <rect
        x="438"
        y="335"
        width="124"
        height="70"
        fill="#E2E8F0"
        fillOpacity="0.6"
        stroke="#64748B"
        strokeWidth="1.4"
      />
      <line x1="438" y1="335" x2="562" y2="405" stroke="#94A3B8" strokeWidth="1" strokeDasharray="4 3" />
      <line x1="562" y1="335" x2="438" y2="405" stroke="#94A3B8" strokeWidth="1" strokeDasharray="4 3" />
      <rect x="454" y="361" width="92" height="18" rx="2" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.8" />
      <text
        x="500"
        y="373"
        textAnchor="middle"
        fill="#334155"
        fontSize="9.5"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
      >
        NÚCLEO H°A°
      </text>

      {/* Cabezales de pilotes (rectángulos técnicos en cada intersección) */}
      {ejesX.map((ex) =>
        lineasY.map((ly) => (
          <g key={`cab-${ex.label}${ly.label}`}>
            <rect
              x={ex.x - 26}
              y={ly.y - 26}
              width="52"
              height="52"
              fill="#FFFFFF"
              fillOpacity="0.7"
              stroke="#64748B"
              strokeWidth="1.2"
            />
            <circle
              cx={ex.x}
              cy={ly.y}
              r="18"
              fill="none"
              stroke="#94A3B8"
              strokeWidth="1"
              strokeDasharray="3 2"
            />
          </g>
        ))
      )}

      {/* Ejes verticales A, B, C */}
      {ejesX.map((ex) => (
        <g key={`eje-x-${ex.label}`}>
          <line
            x1={ex.x}
            y1="62"
            x2={ex.x}
            y2="660"
            stroke="#0F172A"
            strokeWidth="1"
            strokeDasharray="12 5 2 5"
            opacity="0.55"
          />
          <circle cx={ex.x} cy="48" r="15" fill="#0F172A" />
          <text
            x={ex.x}
            y="53"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="14"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ex.label}
          </text>
          <circle cx={ex.x} cy="672" r="12" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <text
            x={ex.x}
            y="676"
            textAnchor="middle"
            fill="#0F172A"
            fontSize="12"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ex.label}
          </text>
        </g>
      ))}

      {/* Líneas horizontales 1, 2, 3, 4 */}
      {lineasY.map((ly) => (
        <g key={`linea-y-${ly.label}`}>
          <line
            x1="82"
            y1={ly.y}
            x2="915"
            y2={ly.y}
            stroke="#0F172A"
            strokeWidth="1"
            strokeDasharray="12 5 2 5"
            opacity="0.55"
          />
          <circle cx="58" cy={ly.y} r="15" fill="#0F172A" />
          <text
            x="58"
            y={ly.y + 5}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="14"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ly.label}
          </text>
          <circle cx="932" cy={ly.y} r="12" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <text
            x="932"
            y={ly.y + 4}
            textAnchor="middle"
            fill="#0F172A"
            fontSize="12"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ly.label}
          </text>
        </g>
      ))}

      {/* Cotas horizontales superiores */}
      <g stroke="#334155" strokeWidth="1.1">
        <line x1="230" y1="84" x2="770" y2="84" />
        <line x1="225" y1="89" x2="235" y2="79" strokeWidth="1.6" />
        <line x1="495" y1="89" x2="505" y2="79" strokeWidth="1.6" />
        <line x1="765" y1="89" x2="775" y2="79" strokeWidth="1.6" />
      </g>
      <g fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700" fill="#0F172A">
        <rect x="336" y="72" width="58" height="16" fill="#FFFFFF" />
        <text x="365" y="84" textAnchor="middle">5.40 m</text>
        <rect x="606" y="72" width="58" height="16" fill="#FFFFFF" />
        <text x="635" y="84" textAnchor="middle">5.40 m</text>
      </g>

      {/* Cotas verticales izquierdas */}
      <g stroke="#334155" strokeWidth="1.1">
        <line x1="108" y1="160" x2="108" y2="580" />
        <line x1="103" y1="165" x2="113" y2="155" strokeWidth="1.6" />
        <line x1="103" y1="305" x2="113" y2="295" strokeWidth="1.6" />
        <line x1="103" y1="445" x2="113" y2="435" strokeWidth="1.6" />
        <line x1="103" y1="585" x2="113" y2="575" strokeWidth="1.6" />
      </g>
      <g fontFamily="JetBrains Mono, monospace" fontSize="10.5" fontWeight="700" fill="#0F172A">
        <text x="98" y="234" textAnchor="middle" transform="rotate(-90 98 234)">4.20 m</text>
        <text x="98" y="374" textAnchor="middle" transform="rotate(-90 98 374)">4.20 m</text>
        <text x="98" y="514" textAnchor="middle" transform="rotate(-90 98 514)">4.20 m</text>
      </g>

      {/* Rosa de Norte */}
      <g transform="translate(918 68)">
        <circle cx="0" cy="0" r="18" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.3" />
        <polygon points="0,-13 5,2 0,-1 -5,2" fill="#0F172A" />
        <polygon points="0,13 5,2 0,-1 -5,2" fill="#CBD5E1" />
        <text
          x="0"
          y="-22"
          textAnchor="middle"
          fontSize="10"
          fontWeight="800"
          fill="#0F172A"
          fontFamily="JetBrains Mono, monospace"
        >
          N
        </text>
      </g>

      {/* Rótulo técnico inferior derecho */}
      <g transform="translate(796 636)">
        <rect width="176" height="56" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.3" />
        <line x1="0" y1="20" x2="176" y2="20" stroke="#CBD5E1" strokeWidth="1" />
        <line x1="92" y1="20" x2="92" y2="56" stroke="#CBD5E1" strokeWidth="1" />
        <text x="8" y="14" fontSize="9.5" fontWeight="800" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
          PL-EST-01 · TORRE SUR
        </text>
        <text x="8" y="35" fontSize="8.5" fontWeight="600" fill="#475569" fontFamily="JetBrains Mono, monospace">
          ESC 1:100
        </text>
        <text x="8" y="49" fontSize="8.5" fontWeight="600" fill="#475569" fontFamily="JetBrains Mono, monospace">
          COTAS: METROS
        </text>
        <text x="100" y="35" fontSize="8.5" fontWeight="700" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
          H°A° H-25
        </text>
        <text x="100" y="49" fontSize="8.5" fontWeight="600" fill="#D97706" fontFamily="JetBrains Mono, monospace">
          12 PILOTES
        </text>
      </g>
    </svg>
  );
}

function SvgNaveIndustrial() {
  const ejesX = [
    { label: 'A', x: 180 },
    { label: 'B', x: 393 },
    { label: 'C', x: 607 },
    { label: 'D', x: 820 },
  ];
  const lineasY = [
    { label: '1', y: 190 },
    { label: '2', y: 370 },
    { label: '3', y: 550 },
  ];

  return (
    <svg
      viewBox="0 0 1000 720"
      className="w-full h-full block select-none bg-white"
      role="img"
      aria-label="Plano técnico de replanteo de pilotes — Nave Industrial"
    >
      {/* Marco técnico */}
      <rect x="14" y="14" width="972" height="692" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
      <rect x="20" y="20" width="960" height="680" fill="none" stroke="#94A3B8" strokeWidth="0.8" />

      {/* Silueta de la nave industrial */}
      <rect
        x="130"
        y="145"
        width="740"
        height="450"
        fill="#F8FAFC"
        stroke="#334155"
        strokeWidth="1.8"
      />

      {/* Franja puente grúa */}
      <rect
        x="180"
        y="344"
        width="640"
        height="52"
        fill="#FEF3C7"
        fillOpacity="0.45"
        stroke="#F59E0B"
        strokeWidth="1.2"
        strokeDasharray="8 4"
      />
      <text
        x="500"
        y="336"
        textAnchor="middle"
        fill="#92400E"
        fontSize="10"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
        letterSpacing="1.4"
      >
        EJE PUENTE GRÚA 10 TN — BASES REFORZADAS Ø 0.80 m
      </text>

      {/* Dársena de carga lateral */}
      <rect
        x="870"
        y="270"
        width="54"
        height="200"
        fill="#F1F5F9"
        stroke="#64748B"
        strokeWidth="1.3"
        strokeDasharray="6 3"
      />
      <text
        x="897"
        y="370"
        textAnchor="middle"
        fill="#475569"
        fontSize="9.5"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
        transform="rotate(-90 897 370)"
      >
        DÁRSENA DE CARGA
      </text>

      {/* Vigas de riostra perimetrales e interiores */}
      <g stroke="#CBD5E1" strokeWidth="11" opacity="0.7">
        {lineasY.map((ly) => (
          <line key={`nvh-${ly.label}`} x1="180" y1={ly.y} x2="820" y2={ly.y} />
        ))}
        {ejesX.map((ex) => (
          <line key={`nvv-${ex.label}`} x1={ex.x} y1="190" x2={ex.x} y2="550" />
        ))}
      </g>

      {/* Cabezales */}
      {ejesX.map((ex) =>
        lineasY.map((ly) => (
          <g key={`ncab-${ex.label}${ly.label}`}>
            <rect
              x={ex.x - 28}
              y={ly.y - 28}
              width="56"
              height="56"
              fill="#FFFFFF"
              fillOpacity="0.8"
              stroke="#475569"
              strokeWidth="1.2"
            />
            <circle
              cx={ex.x}
              cy={ly.y}
              r="20"
              fill="none"
              stroke="#94A3B8"
              strokeWidth="1"
              strokeDasharray="3 2"
            />
          </g>
        ))
      )}

      {/* Ejes A, B, C, D */}
      {ejesX.map((ex) => (
        <g key={`neje-x-${ex.label}`}>
          <line
            x1={ex.x}
            y1="64"
            x2={ex.x}
            y2="650"
            stroke="#0F172A"
            strokeWidth="1"
            strokeDasharray="12 5 2 5"
            opacity="0.55"
          />
          <circle cx={ex.x} cy="48" r="15" fill="#0F172A" />
          <text
            x={ex.x}
            y="53"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="14"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ex.label}
          </text>
          <circle cx={ex.x} cy="664" r="12" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
          <text
            x={ex.x}
            y="668"
            textAnchor="middle"
            fill="#0F172A"
            fontSize="12"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ex.label}
          </text>
        </g>
      ))}

      {/* Líneas 1, 2, 3 */}
      {lineasY.map((ly) => (
        <g key={`nlinea-y-${ly.label}`}>
          <line
            x1="78"
            y1={ly.y}
            x2="868"
            y2={ly.y}
            stroke="#0F172A"
            strokeWidth="1"
            strokeDasharray="12 5 2 5"
            opacity="0.55"
          />
          <circle cx="56" cy={ly.y} r="15" fill="#0F172A" />
          <text
            x="56"
            y={ly.y + 5}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="14"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {ly.label}
          </text>
        </g>
      ))}

      {/* Cotas horizontales */}
      <g stroke="#334155" strokeWidth="1.1">
        <line x1="180" y1="90" x2="820" y2="90" />
        {[180, 393, 607, 820].map((cx) => (
          <line key={cx} x1={cx - 5} y1="95" x2={cx + 5} y2="85" strokeWidth="1.6" />
        ))}
      </g>
      <g fontFamily="JetBrains Mono, monospace" fontSize="11" fontWeight="700" fill="#0F172A">
        {[
          { x: 286, txt: '6.40 m' },
          { x: 500, txt: '6.40 m' },
          { x: 713, txt: '6.40 m' },
        ].map((c) => (
          <g key={c.x}>
            <rect x={c.x - 28} y="79" width="56" height="16" fill="#FFFFFF" />
            <text x={c.x} y="91" textAnchor="middle">{c.txt}</text>
          </g>
        ))}
      </g>

      {/* Cotas verticales */}
      <g stroke="#334155" strokeWidth="1.1">
        <line x1="100" y1="190" x2="100" y2="550" />
        {[190, 370, 550].map((cy) => (
          <line key={cy} x1="95" y1={cy + 5} x2="105" y2={cy - 5} strokeWidth="1.6" />
        ))}
      </g>
      <g fontFamily="JetBrains Mono, monospace" fontSize="10.5" fontWeight="700" fill="#0F172A">
        <text x="90" y="280" textAnchor="middle" transform="rotate(-90 90 280)">7.50 m</text>
        <text x="90" y="460" textAnchor="middle" transform="rotate(-90 90 460)">7.50 m</text>
      </g>

      {/* Rótulo */}
      <g transform="translate(778 634)">
        <rect width="194" height="58" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.3" />
        <line x1="0" y1="20" x2="194" y2="20" stroke="#CBD5E1" strokeWidth="1" />
        <line x1="98" y1="20" x2="98" y2="58" stroke="#CBD5E1" strokeWidth="1" />
        <text x="8" y="14" fontSize="9.5" fontWeight="800" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
          PL-FUN-04 · NAVE B
        </text>
        <text x="8" y="36" fontSize="8.5" fontWeight="600" fill="#475569" fontFamily="JetBrains Mono, monospace">
          ESC 1:150
        </text>
        <text x="8" y="50" fontSize="8.5" fontWeight="600" fill="#475569" fontFamily="JetBrains Mono, monospace">
          19.20 x 15.00 m
        </text>
        <text x="106" y="36" fontSize="8.5" fontWeight="700" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
          H°A° H-30
        </text>
        <text x="106" y="50" fontSize="8.5" fontWeight="600" fill="#D97706" fontFamily="JetBrains Mono, monospace">
          12 PILOTES
        </text>
      </g>
    </svg>
  );
}

/**
 * Fondo técnico cuando se carga un PDF escaneado por IA en demo
 */
export function SvgPdfSimulado({ nombreArchivo }: { nombreArchivo: string }) {
  return (
    <svg
      viewBox="0 0 1000 720"
      className="w-full h-full block select-none bg-white"
      role="img"
      aria-label={`Plano PDF importado: ${nombreArchivo}`}
    >
      <rect x="14" y="14" width="972" height="692" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
      <rect x="24" y="24" width="952" height="672" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
      {[200, 400, 600, 800].map((x, idx) => (
        <g key={x}>
          <line x1={x} y1="70" x2={x} y2="650" stroke="#94A3B8" strokeDasharray="10 5" strokeWidth="1" />
          <circle cx={x} cy="52" r="14" fill="#0F172A" />
          <text
            x={x}
            y="57"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="13"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {['A', 'B', 'C', 'D'][idx]}
          </text>
        </g>
      ))}
      {[190, 360, 530].map((y, idx) => (
        <g key={y}>
          <line x1="80" y1={y} x2="920" y2={y} stroke="#94A3B8" strokeDasharray="10 5" strokeWidth="1" />
          <circle cx="58" cy={y} r="14" fill="#0F172A" />
          <text
            x="58"
            y={y + 5}
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="13"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {idx + 1}
          </text>
        </g>
      ))}
      <rect x="140" y="135" width="720" height="450" fill="none" stroke="#334155" strokeWidth="1.6" />
      <g transform="translate(650 632)">
        <rect width="316" height="52" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.3" />
        <text x="10" y="22" fontSize="10" fontWeight="800" fill="#0F172A" fontFamily="JetBrains Mono, monospace">
          PDF IMPORTADO · ESCANEO IA
        </text>
        <text x="10" y="40" fontSize="9.5" fontWeight="600" fill="#475569" fontFamily="JetBrains Mono, monospace">
          {nombreArchivo.slice(0, 38)}
        </text>
      </g>
    </svg>
  );
}
