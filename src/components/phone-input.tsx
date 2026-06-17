import * as React from "react";
import { Input } from "@/components/ui/input";
import { maskPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

type PhoneInputProps = Omit<React.ComponentProps<typeof Input>, "type" | "inputMode" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
};

const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ value, onValueChange, className, placeholder = "(11) 99999-9999", ...props }, ref) => (
    <Input
      ref={ref}
      type="tel"
      inputMode="numeric"
      autoComplete="tel"
      className={cn(className)}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onValueChange(maskPhone(e.target.value))}
      {...props}
    />
  ),
);
PhoneInput.displayName = "PhoneInput";

export { PhoneInput };
