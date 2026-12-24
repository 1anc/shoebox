"use client";

import { PullToRefresh } from "@shoebox/ui/shoebox/pull-to-refresh";
import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { CategoriesPage, type CategoriesView } from "./categories-page";
import { applyCategoryChange } from "./category-changes";
import { CategoryManager } from "./category-manager";
import { TIME_ZONE_COOKIE } from "./filter-counts";
import { Sidebar } from "./sidebar";
import { TabBar, tabOf } from "./tab-bar";
import type { LibraryCategory, LibraryTag, PlaceCounts } from "./types";
import { useInstant } from "./instant";
import { UndoProvider } from "./undo";
import { useRefreshOnReturn } from "./use-refresh-on-return";

type FrameValue = {
  categories: LibraryCategory[];
  /** Every live tag, A to Z (spec 4.3). */
  tags: LibraryTag[];
  /** True from a click in the sidebar until the new place's list arrives. */
  pending: boolean;
  /** Goes up by one each time the sidebar's "+ New" is pressed. */
  newRequests: number;
  /** Goes up by one each time a phone tab is tapped. */
  tabTaps: number;
  /** The place on screen before this one, or undefined on the first page. */
  previous: string | null | undefined;
  /** Marks a place as clicked, until its page arrives (as the sidebar does). */
  go: (place: string | null) => void;
  /** The Categories page's search, sort and "Show empty", kept while the owner opens a category. */
  categoriesView: CategoriesView;
  /** How many items are in Trash, for the Library's ⋯ menu. */
  trashCount: number;
  setCategoriesView: Dispatch<SetStateAction<CategoriesView>>;
};

const FIRST_VIEW: CategoriesView = { find: "", sort: "az", showEmpty: false };

const FrameContext = createContext<FrameValue>({
  categories: [],
  tags: [],
  pending: false,
  newRequests: 0,
  tabTaps: 0,
  previous: undefined,
  go: () => {},
  categoriesView: FIRST_VIEW,
  setCategoriesView: () => {},
  trashCount: 0,
});

const CATEGORIES = { name: "categories" };

/** What the list screens share with the frame around them. */
export function useFrame() {
  return useContext(FrameContext);
}

/** Places with their own address, besides categories (spec 1b: Inbox, Trash, the Categories page, Review). */
const PLACES = ["inbox", "trash", "categories", "review"];

/** The place an address shows: a category id, "inbox", "trash", "categories", "review", or null for the Library. */
function placeOf(path: string): string | null {
  const named = path.slice(1);
  if (PLACES.includes(named)) return named;
  const m = /^\/[ct]\/([^/]+)/.exec(path);
  return m ? decodeURIComponent(m[1]!) : null;
}

type FrameProps = {
  categories: LibraryCategory[];
  tags: LibraryTag[];
  counts: PlaceCounts;
  /** Suggestions waiting in Review (spec 4.4). */
  reviewCount?: number;
  /** Who is signed in, so unsaved changes are only ever shown to the person who made them. */
  account: string;
  /** When this data was loaded, by the server's clock (instant.tsx). */
  loadedAt: number;
  children: ReactNode;
};

/**
 * The part of the app that stays on screen while you move between the
 * Library, the Inbox and categories (spec 1b): the sidebar, and on the phone
 * the tab bar. Only the list reloads, so a click fetches one list and
 * nothing else.
 */
export function Frame(props: FrameProps) {
  // The Undo notice is shared by the whole frame, so it sits around it.
  return (
    <UndoProvider account={props.account}>
      <FrameBody {...props} />
    </UndoProvider>
  );
}

function FrameBody({
  categories: fromServer,
  tags,
  counts,
  reviewCount = 0,
  loadedAt,
  children,
}: FrameProps) {
  // The categories with the owner's latest changes shown at once (architecture pattern 14).
  const [categories, actOnCategories] = useInstant(
    CATEGORIES,
    fromServer,
    loadedAt,
    applyCategoryChange,
  );
  const here = placeOf(usePathname());
  // The place just clicked, until its list arrives: the sidebar marks it at
  // once and the list fades, so the click shows straight away.
  const [going, setGoing] = useState<string | null | undefined>(undefined);
  // Once a new place is on screen (by a click, Back or the browser's back
  // button), the click is done.
  const [shown, setShown] = useState(here);
  const [previous, setPrevious] = useState<string | null | undefined>(undefined);
  if (shown !== here) {
    setPrevious(shown);
    setShown(here);
    setGoing(undefined);
  }
  const pending = going !== undefined && going !== here;
  const activeId = pending ? (going ?? null) : here;
  const [newRequests, setNewRequests] = useState(0);
  const [tabTaps, setTabTaps] = useState(0);
  const [categoriesView, setCategoriesView] = useState(FIRST_VIEW);
  // New saves from the phone or the extension show up without a restart.
  const { refresh, refreshing } = useRefreshOnReturn();
  // Date filters count days where the owner is ("Today" starts at their midnight),
  // so the server learns the browser's time zone (spec 5.2).
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    document.cookie = `${TIME_ZONE_COOKIE}=${tz}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  return (
    <FrameContext.Provider
      value={{
        categories,
        tags,
        pending,
        newRequests,
        tabTaps,
        previous,
        go: setGoing,
        categoriesView,
        setCategoriesView,
        trashCount: counts.trash,
      }}
    >
      <>
        <PullToRefresh onRefresh={refresh} refreshing={refreshing} />
        <CategoryManager categories={categories} act={actOnCategories}>
          <div className="min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]">
            <Sidebar
              counts={counts}
              categories={categories}
              reviewCount={reviewCount}
              activeId={activeId}
              onNew={() => setNewRequests((n) => n + 1)}
              onGo={setGoing}
            />
            {/* On the phone, the end of every list stays clear of the tab bar. */}
            <div className="min-w-0 pb-tabbar lg:h-dvh lg:pb-0">
              {/* The Categories page needs only what the frame already has, so
                  it shows the moment it's tapped, without waiting for the
                  server (the owner found the first tap slow). The server's copy
                  replaces it when it arrives. */}
              {pending && going === "categories" ? (
                <CategoriesPage lastUsed={{}} early />
              ) : (
                children
              )}
            </div>
          </div>
          <TabBar
            current={tabOf(activeId)}
            reviewCount={reviewCount}
            onGo={(place) => {
              setTabTaps((n) => n + 1);
              setGoing(place);
            }}
          />
        </CategoryManager>
      </>
    </FrameContext.Provider>
  );
}
