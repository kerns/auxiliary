import Editor from './Editor'
import { useSession } from './session'

// Refreshing a control or its help text must not release and reacquire a draft lock.
export default function App() {
  const session = useSession()
  return <Editor session={session} />
}
