"use client";

import { Croissant, Landmark, Server } from "lucide-react";
import { useState } from "react";
import { CategoryPicker, type PickerCategory } from "@shoebox/ui/shoebox/category-picker";

const sample: PickerCategory[] = [
  { id: "food", name: "Food", parent_id: null },
  { id: "recipes", name: "Recipes", parent_id: "food" },
  { id: "bread", name: "Bread", parent_id: "recipes", icon: Croissant },
  { id: "homelab", name: "Homelab", parent_id: null, icon: Server },
  { id: "paris", name: "Paris", parent_id: null, icon: Landmark },
];

/** The shared category picker with made-up categories (Issue #10). */
export function CategoryPickerDemo() {
  const [categories, setCategories] = useState(sample);
  const [picked, setPicked] = useState(["bread"]);
  return (
    <div className="flex flex-col gap-space-2">
      <CategoryPicker
        categories={categories}
        picked={picked}
        onPickedChange={setPicked}
        suggested={["bread", "homelab", "paris"]}
        onCreate={async (name, parentId) => {
          const id = `new-${categories.length}`;
          setCategories((c) => [...c, { id, name: name.trim(), parent_id: parentId }]);
          return { id };
        }}
      />
      <p className="type-meta text-ink-3" aria-live="polite">
        Ticked: {picked.length}
      </p>
    </div>
  );
}
