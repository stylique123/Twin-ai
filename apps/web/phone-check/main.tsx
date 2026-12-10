import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '../src/index.css'
import V2Create from '../src/pages/v2/V2Create'
import V2Flow from '../src/pages/v2/V2Flow'

// ?screen=create opens Create; ?screen=flow opens the flow with a fictional idea.
const screen = new URLSearchParams(location.search).get('screen') ?? 'create'
const setup = { start: 'idea', reference_note: 'Why my small-batch coffee sells out by nine', goal: 'teach', target_seconds: 60 }
const entry = screen === 'flow' ? { pathname: '/v2/building', state: { setup } } : { pathname: '/v2' }

createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes>
      <Route path="/v2" element={<V2Create />} />
      <Route path="/v2/building" element={<V2Flow />} />
      <Route path="*" element={<p data-testid="left-create">left</p>} />
    </Routes>
  </MemoryRouter>,
)
