// Adapted from shadcn/ui Base Nova. The editor supplies the size and color tokens.
import { ChangeDot } from './ChangeDot'
import { ChevronLeft } from 'lucide-react'
import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

const buttonVariants = cva('button', {
  variants: {
    variant: { default: 'solid', outline: 'outline', ghost: 'ghost' },
    size: { default: '', icon: 'icon', 'icon-field': 'icon icon-field' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
})

type Props = Omit<ButtonPrimitive.Props, 'className'> &
  VariantProps<typeof buttonVariants> & { className?: string | undefined }

export function Button({ variant, size, className, type = 'button', ...props }: Props) {
  return (
    <ButtonPrimitive
      data-slot="button"
      type={type}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  )
}

export function BackLabel({ destination, compact }: { destination: string; compact?: boolean }) {
  return (
    <>
      <ChevronLeft data-icon="inline-start" />
      {compact ? (
        <>
          <span className="back-destination">{destination}</span>
          <span className="back-short">Back</span>
        </>
      ) : (
        destination
      )}
    </>
  )
}

// Keep the destination and current title separate, even when the pill is compact.
export function BackHeading({
  label,
  destination,
  children,
  changed,
  disabled,
  onClick,
}: {
  label: string
  destination: string
  children: string | undefined
  changed?: boolean
  disabled?: boolean | undefined
  onClick: () => void
}) {
  return (
    <div className="back-heading">
      <Button
        variant="ghost"
        className="back-button"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={onClick}
      >
        <BackLabel destination={destination} compact />
      </Button>
      <h2 title={children}>
        <span className="current-name">{children}</span>
        <ChangeDot changed={changed} />
        {changed && <span className="sr-only">Unsaved changes</span>}
      </h2>
    </div>
  )
}
