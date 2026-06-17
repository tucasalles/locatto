import { useRef } from "react";
import { User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PhotoFieldProps = {
  value: string;
  onChange: (url: string) => void;
  onFileSelect?: (file: File | null) => void;
  label?: string;
  hint?: string;
};

export function PhotoField({ value, onChange, onFileSelect, label = "Foto", hint }: PhotoFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-start gap-4 mt-1">
        {value ? (
          <img src={value} alt="" className="w-16 h-16 rounded-full object-cover border shrink-0" />
        ) : (
          <div className="w-16 h-16 rounded-full bg-muted border flex items-center justify-center shrink-0">
            <User className="w-7 h-7 text-muted-foreground" />
          </div>
        )}
        <div className="flex-1 space-y-2 min-w-0">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
              Escolher imagem
            </Button>
            {value && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange("");
                  onFileSelect?.(null);
                }}
              >
                Remover
              </Button>
            )}
          </div>
          <Input
            value={value.startsWith("blob:") ? "" : value}
            onChange={(e) => {
              onFileSelect?.(null);
              onChange(e.target.value);
            }}
            placeholder="ou cole a URL da foto"
            className="text-sm"
          />
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          if (file) {
            onFileSelect?.(file);
            onChange(URL.createObjectURL(file));
          }
          e.target.value = "";
        }}
      />
    </div>
  );
}
