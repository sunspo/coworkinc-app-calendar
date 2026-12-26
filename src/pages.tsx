"use client";

import p1 from "./pages/(calendar)/calendar/page";
import p2 from "./pages/(calendar)/layout";
import { UpcomingSidebar } from "./pages/(calendar)/upcoming-sidebar";
import meetings from "./pages/(calendar)/meetings/page";

/** Screens and layouts by the name the thin files in src/app ask for. */
export default {
	"calendar": p1,
	"layout": p2,
	"upcoming-sidebar": UpcomingSidebar,
	"calendar/meetings": meetings,
};
