import fs from "fs";

// Fix alert toast: don't toast historical unread on first poll
{
  const rel = "console-ui/src/components/console-shell.tsx";
  let t = fs.readFileSync(rel, "utf8");
  if (!t.includes("const firstPoll = useRef(true)")) {
    t = t.replace(
      "const seenAlertIds = useRef<Set<string>>(new Set());",
      "const seenAlertIds = useRef<Set<string>>(new Set());\n  const firstPoll = useRef(true);",
    );
  }
  t = t.replace(
    `          if (!a.readAt && !seenAlertIds.current.has(a.id)) {
            seenAlertIds.current.add(a.id);
            toast.info(a.title);
          }`,
    `          if (!a.readAt && !seenAlertIds.current.has(a.id)) {
            seenAlertIds.current.add(a.id);
            if (!firstPoll.current) toast.info(a.title);
          }`,
  );
  if (!t.includes("firstPoll.current = false")) {
    t = t.replace(
      "        setAlerts(next);\n      } catch {",
      "        setAlerts(next);\n        firstPoll.current = false;\n      } catch {",
    );
  }
  fs.writeFileSync(rel, t);
  console.log("fixed alert toast first-poll");
}

// Replace a few native selects with ListSelect in high-traffic pages
function replaceSelectInFile(rel, patterns) {
  let t = fs.readFileSync(rel, "utf8");
  if (!t.includes("ListSelect")) {
    // add import
    if (t.includes('from "@/components/list-controls"')) {
      // already
    } else if (t.includes("from '@/components/list-controls'")) {
      // already
    } else {
      const anchor = t.includes('from "@/components/ui-kit"')
        ? 'from "@/components/ui-kit";'
        : null;
      if (anchor) {
        t = t.replace(
          anchor,
          `${anchor}\nimport { ListSelect } from "@/components/list-controls";`,
        );
      }
    }
  }
  let changed = false;
  for (const [from, to] of patterns) {
    if (t.includes(from)) {
      t = t.replace(from, to);
      changed = true;
    }
  }
  if (changed) {
    fs.writeFileSync(rel, t);
    console.log("selects patched", rel);
  } else {
    console.log("no select patterns matched", rel);
  }
}

// Pick-pack warehouse select — leave complex ones; patch settings staff role if native
{
  const rel = "console-ui/src/app/settings/page.tsx";
  let t = fs.readFileSync(rel, "utf8");
  if (t.includes("<select") && !t.includes("ListSelect")) {
    if (!t.includes('from "@/components/list-controls"')) {
      t = t.replace(
        'from "@/components/ui-kit";',
        'from "@/components/ui-kit";\nimport { ListSelect } from "@/components/list-controls";',
      );
    }
    // Generic conversion is risky; convert simple role select if present
    t = t.replace(
      /<select\s+className="field"([\s\S]*?)>([\s\S]*?)<\/select>/g,
      (m, attrs, options) => {
        // Only convert if options are static <option value=...>
        if (!/<option\s+value=/.test(options)) return m;
        if (/multiple|size=/.test(attrs)) return m;
        const valueMatch = attrs.match(/value=\{([^}]+)\}/);
        const onChangeMatch = attrs.match(/onChange=\{([^}]+)\}/);
        if (!valueMatch || !onChangeMatch) return m;
        const opts = [];
        const re = /<option\s+value=\{?"([^"}]*)"\}?>([^<]*)<\/option>/g;
        let om;
        while ((om = re.exec(options))) {
          opts.push(`{ value: "${om[1]}", label: "${om[2].trim()}" }`);
        }
        // also value={x} without quotes
        const re2 =
          /<option\s+value=\{([^}]+)\}>([^<]*)<\/option>/g;
        while ((om = re2.exec(options))) {
          opts.push(`{ value: String(${om[1]}), label: "${om[2].trim()}" }`);
        }
        if (!opts.length) return m;
        // Extract onChange body carefully — keep original onChange by wrapping
        return `<ListSelect${attrs.replace(/className="field"/, ' className="w-full"')} options={[${opts.join(", ")}]} />`.replace(
          /onChange=\{(\w+)\}/,
          'onChange={(v) => $1({ target: { value: v } } as React.ChangeEvent<HTMLSelectElement>)}',
        );
      },
    );
    fs.writeFileSync(rel, t);
    console.log("settings selects attempted");
  }
}

console.log("select/toast polish done");
