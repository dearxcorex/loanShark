import { APP_TIMEZONE } from "@loanshark/shared";
import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import { th } from "react-day-picker/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatThaiDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { t } from "@/strings";

export function DatePicker({
  value,
  onChange,
  placeholder = t.common.pickDate,
  className,
  id,
}: {
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          data-empty={!value}
          className={cn(
            "w-full justify-between bg-card px-3.5 font-normal data-[empty=true]:text-muted-foreground",
            className,
          )}
        >
          {value ? formatThaiDate(value) : placeholder}
          <CalendarIcon aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={th}
          timeZone={APP_TIMEZONE}
          selected={value}
          onSelect={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
