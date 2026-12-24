"use client";

import { PullToRefresh } from "@shoebox/ui/shoebox/pull-to-refresh";
import { usePathname, useRouter } from "next/navigation";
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
import { openAddress } from "./use-open-address";
import { closeOutOfSight, onBookmarkStep } from "./use-back-closes";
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
  /** The place whose page is on screen, whatever was clicked since. */
  here: string | null;
  /** Stays here: calls off a page that was clicked and is still on its way. */
  callOff: () => void;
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
  here: null,
  callOff: () => {},
  go: () => {},
  categoriesView: FIRST_VIEW,
  setCategoriesView: () => {},
  trashCount: 0,
});

/** What the list screens share with the frame around them. */
export function useFrame() {
  return useContext(FrameContext);
}

/** Places with their own address, besides categories (spec 1b: Inbox, Trash, the Categories page, Review). */
const PLACES = ["inbox", "trash", "categories", "review"];

/** The address of a place, as the sidebar links to it. */
export function hrefOf(place: string | null): string {
  if (place === null) return "/";
  return PLACES.includes(place) ? `/${place}` : `/c/${place}`;
}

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
    <UndoProvider>
      <FrameBody {...props} />
    </UndoProvider>
  );
}

function FrameBody({
  categories: fromServer,
  tags,
  counts,
  reviewCount = 0,
  children,
}: FrameProps) {
  // The categories with the owner's latest changes shown at once (architecture pattern 14).
  const [categories, actOnCategories] = useInstant(fromServer, applyCategoryChange);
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
  const router = useRouter();
  function callOff() {
    if (!pending) return;
    setGoing(undefined);
    // Going to where we already are is what makes the router drop the other page.
    router.replace(openAddress(window.location.href, null, "page"), { scroll: false });
  }
  const [newRequests, setNewRequests] = useState(0);
  const [tabTaps, setTabTaps] = useState(0);
  const [categoriesView, setCategoriesView] = useState(FIRST_VIEW);
  // Back or Forward calls off a page that was still on its way. When it lands
  // on the same place, the address alone doesn't show that.
  useEffect(() => {
    const calledOff = () => setGoing(undefined);
    window.addEventListener("popstate", calledOff);
    return () => window.removeEventListener("popstate", calledOff);
  }, []);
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
        here,
        callOff,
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
            onGo={(place, e) => {
              // The tab of the list under an open bookmark only closes the bookmark.
              if (place === here && onBookmarkStep()) {
                e.preventDefault();
                closeOutOfSight();
                callOff();
              }
              setTabTaps((n) => n + 1);
              setGoing(place);
            }}
          />
        </CategoryManager>
      </>
    </FrameContext.Provider>
  );
}
