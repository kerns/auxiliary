import { createContext } from 'react'
import type { Destinations } from '../src/inline-links'

export const LinkContext = createContext<Destinations | undefined>(undefined)
