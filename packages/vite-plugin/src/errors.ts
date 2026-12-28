export class DuplicateKey extends Error {}

export class Locked extends Error {
  readonly code = 'locked'
  constructor(file: string) {
    super('Save blocked by ' + file + '.lock. Wait for other writers, then retry. If it persists, see “Interrupted saves” in the plugin README.')
  }
}

export class DeclarationFile extends Error {
  constructor(readonly kind: 'references' | 'media' | 'collection') {
    super({
      references: 'Edit the reference rules directly',
      media: 'Edit the image catalog directly',
      collection: 'Edit the collection declaration directly',
    }[kind])
  }
}

export class Conflict extends Error {
  override name = 'Conflict'
  readonly code = 'conflict'
}

export type Problem = {
  code: 'missing' | 'wrong-kind' | 'duplicate' | 'ambiguous' | 'unpublished'
  kind: string
  id: string
  file: string
  field: string
  candidates: string[]
}

export class ReferenceProblem extends Error {
  override name = 'ReferenceProblem'
  readonly code = 'invalid-reference'
  constructor(readonly problem: Problem) {
    super(problem.file + ' → ' + problem.field + ': ' + problem.code + ' ' + problem.kind + ' reference')
  }
}

// Adapters choose what to display. The log needs only the operation outcome.
export function operationFailure(error: unknown) {
  return error instanceof Conflict || error instanceof ReferenceProblem || error instanceof Locked ? error : undefined
}
