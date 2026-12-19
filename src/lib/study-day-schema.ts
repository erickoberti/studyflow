import { z } from "zod";
import { studyDayKey } from "@/lib/study-insights";

export const studyDaySchema = z.iso.date().refine((day) => day <= studyDayKey(new Date()), "A data do estudo não pode ser futura.");
