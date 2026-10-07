/* @refresh reset */
import React from "react";
import {
  state,
  prop,
  useComponent,
  eventHandler,
  textValue,
  Input,
} from "$lib/reactivity";
interface Props {
  value: string;
  id?: string;
  placeholder?: string;
  autocomplete?: React.InputHTMLAttributes<HTMLInputElement>["autoComplete"];
  minlength?: number;
  required?: boolean;
  disabled?: boolean;
  class?: string;
  inputClass?: string;
}
export type PasswordInputHandle = {};
export default function PasswordInput(
  __incoming: Props & {
    onValueChange?: (value: Exclude<Props["value"], undefined>) => void;
    ref?: React.Ref<PasswordInputHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let value = prop<Exclude<Props["value"], undefined>>(
        __props,
        "value",
        "",
        true,
      ),
      id = prop<Props["id"]>(__props, "id", undefined, false),
      placeholder = prop<Props["placeholder"]>(
        __props,
        "placeholder",
        undefined,
        false,
      ),
      autocomplete = prop<Props["autocomplete"]>(
        __props,
        "autocomplete",
        undefined,
        false,
      ),
      minlength = prop<Props["minlength"]>(
        __props,
        "minlength",
        undefined,
        false,
      ),
      required = prop<Props["required"]>(__props, "required", undefined, false),
      disabled = prop<Props["disabled"]>(__props, "disabled", undefined, false),
      wrapperClass = prop<Exclude<Props["class"], undefined>>(
        __props,
        "class",
        "",
        false,
      ),
      inputClass = prop<Exclude<Props["inputClass"], undefined>>(
        __props,
        "inputClass",
        "form-input",
        false,
      );
    let visible = state(false);
    return {
      render: () => (
        <>
          {" "}
          <div
            className={["relative " + textValue(wrapperClass.value)]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <Input
              id={id.value}
              type={visible.value ? "text" : "password"}
              value={value.value}
              placeholder={placeholder.value}
              autoComplete={autocomplete.value}
              minLength={minlength.value}
              required={required.value}
              disabled={disabled.value}
              className={[textValue(inputClass.value) + " pr-10"]
                .filter(Boolean)
                .join(" ")}
              onChange={eventHandler((event: any) => {
                value.value = event.currentTarget.value;
              })}
            />{" "}
            <button
              type={"button"}
              tabIndex={-1}
              aria-label={visible.value ? "Hide password" : "Show password"}
              className={[
                "absolute top-1/2 right-2.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 transition hover:text-gray-600 dark:hover:text-gray-300",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={eventHandler(() => (visible.value = !visible.value))}
            >
              {" "}
              {visible.value ? (
                <>
                  {" "}
                  <svg
                    viewBox={"0 0 24 24"}
                    fill={"none"}
                    stroke={"currentColor"}
                    strokeWidth={"1.8"}
                    className={["size-4"].filter(Boolean).join(" ")}
                  >
                    {" "}
                    <path
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                      d={
                        "M3.5 3.5l17 17M10.6 10.7a2.5 2.5 0 0 0 3.6 3.5M7.4 7.2C5.4 8.5 3.9 10.4 3 12c1.6 2.9 4.9 6.5 9 6.5 1.5 0 2.9-.5 4.1-1.2M12 5.5c4.1 0 7.4 3.6 9 6.5-.5.9-1.2 1.9-2.1 2.9"
                      }
                    ></path>{" "}
                  </svg>{" "}
                </>
              ) : (
                <>
                  {" "}
                  <svg
                    viewBox={"0 0 24 24"}
                    fill={"none"}
                    stroke={"currentColor"}
                    strokeWidth={"1.8"}
                    className={["size-4"].filter(Boolean).join(" ")}
                  >
                    {" "}
                    <path
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                      d={
                        "M3 12c1.6-2.9 4.9-6.5 9-6.5s7.4 3.6 9 6.5c-1.6 2.9-4.9 6.5-9 6.5S4.6 14.9 3 12Z"
                      }
                    ></path>{" "}
                    <circle
                      cx={"12"}
                      cy={"12"}
                      r={"2.5"}
                      strokeLinecap={"round"}
                      strokeLinejoin={"round"}
                    ></circle>{" "}
                  </svg>{" "}
                </>
              )}{" "}
            </button>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
