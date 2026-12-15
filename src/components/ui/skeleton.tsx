import { cn } from "@/lib/utils"

// `bg-muted`, not shadcn's `bg-accent`: in House the accent is the
// emerald action colour, which turned every loading placeholder green.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-muted animate-pulse rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }
