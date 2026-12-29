import './strings.js'
import { createRoot } from 'react-dom/client'
import { RackService } from 'racklist'
import 'racklist/rack.css'
import { tr } from 'lilak-ui/i18n.jsx'
import def from './def.jsx'
import Mapping from './Mapping.jsx'
import Import from './Import.jsx'

const slots = {
  tabs: [{ id: 'import', label: tr('si_import'), render: (api) => <Import api={api} /> }],
  views: { flow: (tab, api) => { const m = (api.doc?.mappings || []).find((r) => r.id === tab.who); return m ? <Mapping key={m.id} saved={m} api={api} /> : null } },
}
createRoot(document.getElementById('root')).render(<RackService def={def} slots={slots} />)
