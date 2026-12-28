import * as r0 from "./routes/agent/calendar-confirmation/route";
import * as r1 from "./routes/calendar/events/route";
import * as r2 from "./routes/calendar/events/[eventId]/route";
import * as r3 from "./routes/calendar/events/[eventId]/video/route";
import * as r4 from "./routes/calendar/feed/route";
import * as r5 from "./routes/import/calendar/route";
import * as r6 from "./routes/calendar/association/route";
import * as r7 from "./routes/calendar/association/[id]/route";
import * as r8 from "./routes/calendar/meetings/route";
import * as r9 from "./routes/calendar/meetings/[eventId]/route";
import * as r10 from "./routes/calendar/meetings/[eventId]/agenda/route";
import * as r11 from "./routes/calendar/meetings/[eventId]/agenda/[itemId]/route";

/** Route handlers by the path they answer under /api, picked up by the build's generated app registry. */
export default {
	"agent/calendar-confirmation": r0,
	"calendar/events": r1,
	"calendar/events/[eventId]": r2,
	"calendar/events/[eventId]/video": r3,
	"calendar/feed": r4,
	"import/calendar": r5,
	"calendar/association": r6,
	"calendar/association/[id]": r7,
	"calendar/meetings": r8,
	"calendar/meetings/[eventId]": r9,
	"calendar/meetings/[eventId]/agenda": r10,
	"calendar/meetings/[eventId]/agenda/[itemId]": r11,
};
