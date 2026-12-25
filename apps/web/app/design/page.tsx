import type { Metadata } from "next";
import type { ReactNode } from "react";
import { IconPickerDemo } from "./icon-picker-demo";
import { UndoNoticeDemo } from "./undo-notice-demo";
import { Archive, Bookmark, Inbox, MoreHorizontal, Sparkles, Star, Trash2 } from "lucide-react";
import { Badge } from "@shoebox/ui/components/badge";
import { Button } from "@shoebox/ui/components/button";
import { Checkbox } from "@shoebox/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@shoebox/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@shoebox/ui/components/dropdown-menu";
import { Input } from "@shoebox/ui/components/input";
import { Label } from "@shoebox/ui/components/label";
import { Popover, PopoverContent, PopoverTrigger } from "@shoebox/ui/components/popover";
import { Separator } from "@shoebox/ui/components/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@shoebox/ui/components/sheet";
import { Skeleton } from "@shoebox/ui/components/skeleton";
import { Switch } from "@shoebox/ui/components/switch";
import { Textarea } from "@shoebox/ui/components/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@shoebox/ui/components/tooltip";
import { EmptyState } from "@shoebox/ui/empty-state";
import { Icon, type IconSize } from "@shoebox/ui/icon";
import { DangerButton, DangerDialogFooter } from "@shoebox/ui/shoebox/danger-button";
import { illustrations, type IllustrationName } from "@shoebox/ui/illustrations";
import { CategoryPickerDemo } from "./category-picker-demo";
import { ShoeboxComponents } from "./shoebox-components";
import { ThemeSwitch } from "./theme-switch";

export const metadata: Metadata = { title: "Design system · Shoebox" };

const colours = [
  ["bg-background", "Page"],
  ["bg-surface-2", "Muted surface"],
  ["bg-ink", "Text"],
  ["bg-ink-2", "Text, second"],
  ["bg-ink-3", "Text, grey"],
  ["bg-line", "Lines"],
  ["bg-primary", "Accent (logo green)"],
  ["bg-ai", "AI"],
  ["bg-success", "Success"],
  ["bg-warning", "Warning"],
  ["bg-danger", "Danger"],
  ["bg-reddit", "Reddit"],
  ["bg-series-1", "Chart 1"],
  ["bg-series-2", "Chart 2"],
  ["bg-series-3", "Chart 3"],
  ["bg-series-4", "Chart 4"],
  ["bg-series-5", "Chart 5"],
  ["bg-series-6", "Chart 6"],
] as const;

const typeRoles = [
  ["type-display", "Display", "32 semibold, big numbers"],
  ["type-page", "Page title", "20 semibold, Literata"],
  ["type-heading", "Heading", "18 semibold, Literata"],
  ["type-title", "Bookmark title in a list", "body size, medium"],
  ["type-body", "Body text for notes, inputs and menus", "15 phone, 14 desktop"],
  ["type-control", "Buttons, chips and tabs", "14 medium"],
  ["type-small", "Snippets and helper text", "13"],
  ["type-section", "Section heading", "13 semibold"],
  ["type-meta", "reddit.com · 3 days ago", "12, the grey info line"],
  ["type-label", "Tags and counts", "12 medium"],
  ["type-reader", "Reader text is set for long reading.", "17, Literata"],
] as const;

const iconSizes: [IconSize, string][] = [
  ["xs", "12 tags"],
  ["sm", "14 meta"],
  ["md", "16 default"],
  ["lg", "20 top bar"],
  ["xl", "40 empty"],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-space-3">
      <h2 className="type-heading">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-space-2">{children}</div>;
}

/** Every token and component in one place, like the prototype's Design system page. */
export default function DesignSystemPage() {
  return (
    <TooltipProvider>
      <main className="mx-auto flex max-w-content flex-col gap-space-10 px-gutter py-space-8">
        <header className="flex flex-wrap items-center justify-between gap-space-3">
          <div>
            <h1 className="type-page">Design system</h1>
            <p className="type-small text-ink-3">
              Every colour, size and component in Shoebox. All of it comes from tokens.css.
            </p>
          </div>
          <ThemeSwitch />
        </header>

        <Section title="Shoebox components">
          <ShoeboxComponents />
        </Section>

        <Section title="Category picker">
          <CategoryPickerDemo />
        </Section>

        <Section title="Icon picker">
          <IconPickerDemo />
        </Section>

        <Section title="Undo notice">
          <UndoNoticeDemo />
        </Section>

        <Section title="Colours">
          <div className="grid grid-cols-3 gap-space-3 sm:grid-cols-6">
            {colours.map(([cls, name]) => (
              <div key={cls} className="flex flex-col gap-space-1">
                <div className={`${cls} h-control rounded-md border`} />
                <span className="type-meta text-ink-3">{name}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Text styles">
          <div className="flex flex-col gap-space-3">
            {typeRoles.map(([cls, sample, note]) => (
              <div key={cls} className="flex flex-col">
                <span className={cls}>{sample}</span>
                <span className="type-meta text-ink-3">
                  {cls} · {note}
                </span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Icons">
          <Row>
            {iconSizes.map(([size, note]) => (
              <div key={size} className="flex flex-col items-center gap-space-1 px-space-2">
                <Icon icon={Bookmark} size={size} />
                <span className="type-meta text-ink-3">{note}</span>
              </div>
            ))}
          </Row>
        </Section>

        <Section title="Buttons">
          <Row>
            <Button>Save</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="link">Link</Button>
          </Row>
          <Row>
            <DangerButton>
              <Trash2 /> Move to Trash
            </DangerButton>
            <DangerButton size="sm">Empty Trash</DangerButton>
            <DangerButton>Sign out</DangerButton>
            <DangerButton final>Delete forever</DangerButton>
          </Row>
          <p className="type-small text-ink-3">
            Risky buttons are outlined with red text. Solid red is only for the last
            &ldquo;can&rsquo;t be undone&rdquo; button in a confirm dialog (open
            &ldquo;Dialog&rdquo; below). Next to other actions, a red action goes last in the ⋯
            menu, not on a button. Where it does get a button, it sits apart from positive ones: red
            on the left, Open and Done on the right. In a confirm dialog, Cancel is at the left edge
            and the red button at the right edge.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-space-2">
            <DangerButton>
              <Trash2 /> Move to Trash
            </DangerButton>
            <span className="flex gap-space-2">
              <Button variant="outline">Open</Button>
              <Button>Done</Button>
            </span>
          </div>
          <Row>
            <Button size="sm">Small</Button>
            <Button size="icon" variant="ghost" aria-label="Star">
              <Star />
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon" variant="outline" aria-label="Archive">
                  <Archive />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Archive</TooltipContent>
            </Tooltip>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="More">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem>
                  <Inbox /> Move to Inbox
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <Archive /> Archive
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive">
                  <Trash2 /> Move to Trash
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </Row>
        </Section>

        <Section title="Fields">
          <div className="flex flex-col gap-space-2">
            <Label htmlFor="title">Title</Label>
            <Input id="title" defaultValue="How to keep a sourdough starter alive" />
          </div>
          <div className="flex flex-col gap-space-2">
            <Label htmlFor="note">Note</Label>
            <Textarea id="note" placeholder="What caught your eye?" />
          </div>
          <Row>
            <Checkbox id="unread" defaultChecked />
            <Label htmlFor="unread">Unread only</Label>
            <Separator orientation="vertical" className="mx-space-2" />
            <Switch id="push" defaultChecked />
            <Label htmlFor="push">Morning notification</Label>
          </Row>
        </Section>

        <Section title="Tags and badges">
          <Row>
            <Badge variant="secondary">sourdough</Badge>
            <Badge variant="secondary">
              <Sparkles className="text-ink-3" /> recipe
            </Badge>
            <Badge variant="outline">3 pending</Badge>
            <Badge>New</Badge>
          </Row>
        </Section>

        <Section title="Pop-ups">
          <Row>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">Popover</Button>
              </PopoverTrigger>
              <PopoverContent className="type-small">
                Extra explanations go in small tips like this one.
              </PopoverContent>
            </Popover>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Empty Trash?</DialogTitle>
                  <DialogDescription>
                    12 bookmarks will be deleted for good. This can’t be undone.
                  </DialogDescription>
                </DialogHeader>
                <DangerDialogFooter>
                  <Button variant="outline">Cancel</Button>
                  <DangerButton final>Empty Trash</DangerButton>
                </DangerDialogFooter>
              </DialogContent>
            </Dialog>
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline">Sheet</Button>
              </SheetTrigger>
              <SheetContent side="bottom">
                <SheetHeader>
                  <SheetTitle>Saved to library</SheetTitle>
                </SheetHeader>
              </SheetContent>
            </Sheet>
          </Row>
        </Section>

        <Section title="Loading">
          <div className="flex items-center gap-space-3">
            <Skeleton className="size-thumb rounded-md" />
            <div className="flex flex-1 flex-col gap-space-2">
              <Skeleton className="h-space-4 w-3/4" />
              <Skeleton className="h-space-3 w-1/2" />
            </div>
          </div>
        </Section>

        <Section title="Empty states">
          <div className="grid gap-space-4 sm:grid-cols-2">
            {(Object.keys(illustrations) as IllustrationName[]).map((name) => (
              <div key={name} className="rounded-xl border">
                <EmptyState drawing={name} title={name} text={`The “${name}” drawing.`} />
              </div>
            ))}
          </div>
        </Section>
      </main>
    </TooltipProvider>
  );
}
