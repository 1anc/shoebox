"use client";

import { Clock, Croissant, Inbox, MapPin, Star } from "lucide-react";
import { useState } from "react";
import { CategoryLabel } from "@shoebox/ui/shoebox/category-label";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { SuggestionChip } from "@shoebox/ui/shoebox/suggestion-chip";
import { SearchField } from "@shoebox/ui/shoebox/search-field";
import { SegmentedControl } from "@shoebox/ui/shoebox/segmented-control";
import { Tag } from "@shoebox/ui/shoebox/tag";
import {
  UnderlineTabs,
  UnderlineTabsContent,
  UnderlineTabsList,
  UnderlineTabsTrigger,
} from "@shoebox/ui/shoebox/underline-tabs";

const label = "type-section text-ink-3";

/** Live examples of Shoebox's own components for the Design system page. */
export function ShoeboxComponents() {
  const [query, setQuery] = useState("sourdough");
  const [range, setRange] = useState<"week" | "month" | "year" | "all">("month");
  const [filters, setFilters] = useState<string[]>(["unread"]);
  const [picked, setPicked] = useState(["bread"]);
  const [tags, setTags] = useState(["sourdough", "recipe"]);
  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="flex flex-col gap-space-6">
      <div className="flex flex-col gap-space-2">
        <span className={label}>Search field</span>
        <SearchField
          value={query}
          onValueChange={setQuery}
          placeholder="Search bookmarks"
          label="Search bookmarks"
          shortcut="/"
        />
      </div>

      <div className="flex flex-col gap-space-2">
        <span className={label}>Filter chips (library)</span>
        <div className="flex flex-wrap gap-space-2">
          {[
            ["unread", "Unread", Inbox],
            ["favorites", "Favorites", Star],
            ["reminders", "Reminders", Clock],
          ].map(([id, name, icon]) => (
            <Chip
              key={id as string}
              variant="quiet"
              label={name as string}
              icon={icon as typeof Inbox}
              selected={filters.includes(id as string)}
              onClick={() => toggle(filters, setFilters, id as string)}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-space-2">
        <span className={label}>Category chips (picker)</span>
        <div className="flex flex-wrap gap-space-2">
          <Chip
            label="Bread"
            icon={Croissant}
            count={38}
            selected={picked.includes("bread")}
            onClick={() => toggle(picked, setPicked, "bread")}
          />
          <Chip
            label="Japan"
            icon={MapPin}
            count={12}
            selected={picked.includes("japan")}
            onClick={() => toggle(picked, setPicked, "japan")}
          />
          <Chip
            label="New: Fermentation"
            variant="new"
            selected={picked.includes("new")}
            onClick={() => toggle(picked, setPicked, "new")}
          />
        </div>
      </div>

      <div className="flex flex-col gap-space-2">
        <span className={label}>AI suggestion chips (Review)</span>
        <div className="flex flex-wrap items-center gap-space-2">
          <SuggestionChip label="Bread" icon={Croissant} onApprove={() => {}} onSkip={() => {}} />
          <SuggestionChip label="Sourdough" isNew onApprove={() => {}} onSkip={() => {}} />
          <SuggestionChip
            label="Japan"
            icon={MapPin}
            state="approved"
            onApprove={() => {}}
            onSkip={() => {}}
          />
          <SuggestionChip
            label="Travel"
            icon={MapPin}
            state="skipped"
            onApprove={() => {}}
            onSkip={() => {}}
          />
        </div>
      </div>

      <div className="flex flex-col gap-space-2">
        <span className={label}>Tags and category labels</span>
        <div className="flex flex-wrap items-center gap-space-2">
          {tags.map((t) => (
            <Tag key={t} name={t} onRemove={() => setTags(tags.filter((x) => x !== t))} />
          ))}
          <Tag name="bread" ai />
          <CategoryLabel name="Bread" icon={Croissant} />
          <CategoryLabel name="Japan" icon={MapPin} />
        </div>
      </div>

      <div className="flex flex-col gap-space-2">
        <span className={label}>Segmented control</span>
        <SegmentedControl
          label="Time range"
          value={range}
          onValueChange={setRange}
          options={[
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
            { value: "year", label: "Year" },
            { value: "all", label: "All time" },
          ]}
        />
      </div>

      <div className="flex flex-col gap-space-2">
        <span className={label}>Tab bar</span>
        <UnderlineTabs defaultValue="page">
          <UnderlineTabsList aria-label="Bookmark views">
            <UnderlineTabsTrigger value="page">Page</UnderlineTabsTrigger>
            <UnderlineTabsTrigger value="reader">Reader</UnderlineTabsTrigger>
            <UnderlineTabsTrigger value="details">Details</UnderlineTabsTrigger>
          </UnderlineTabsList>
          <UnderlineTabsContent value="page" className="type-small pt-space-2 text-ink-3">
            The live site.
          </UnderlineTabsContent>
          <UnderlineTabsContent value="reader" className="type-small pt-space-2 text-ink-3">
            The page as clean text.
          </UnderlineTabsContent>
          <UnderlineTabsContent value="details" className="type-small pt-space-2 text-ink-3">
            Categories, tags and notes.
          </UnderlineTabsContent>
        </UnderlineTabs>
      </div>
    </div>
  );
}
