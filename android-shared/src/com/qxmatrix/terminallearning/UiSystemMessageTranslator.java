package com.qxmatrix.terminallearning;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Explicit system-feedback boundary. Never apply this to documents, names or user input. */
public final class UiSystemMessageTranslator {
    private static final Pattern SLOT = Pattern.compile("\\{(\\d+)\\}");
    private final Map<String, String> exact;
    private final List<Rule> rules = new ArrayList<>();

    public UiSystemMessageTranslator(Map<String, String> catalog) {
        exact = new LinkedHashMap<>(catalog);
        for (Map.Entry<String, String> entry : catalog.entrySet()) {
            String source = entry.getKey();
            // Generic layout templates must not match arbitrary source content.
            boolean shortOwnedCounter = source.equals("处理 {0} 份");
            if (source.length() > 1000 || (!shortOwnedCounter && source.codePoints().filter(c -> c >= 0x4e00 && c <= 0x9fff).count() < 4)) continue;
            Matcher slots = SLOT.matcher(source);
            StringBuilder regex = new StringBuilder("\\A");
            List<Integer> indices = new ArrayList<>();
            int position = 0;
            while (slots.find()) {
                regex.append(Pattern.quote(source.substring(position, slots.start()))).append("(.*?)");
                indices.add(Integer.parseInt(slots.group(1)));
                position = slots.end();
            }
            if (indices.isEmpty()) continue;
            regex.append(Pattern.quote(source.substring(position))).append("\\z");
            rules.add(new Rule(Pattern.compile(regex.toString(), Pattern.DOTALL), entry.getValue(), indices, source.length()));
        }
        rules.sort(Comparator.comparingInt((Rule rule) -> rule.length).reversed());
    }

    public String translate(String source) {
        if (source == null) return null;
        String direct = exact.get(source);
        if (direct != null) return direct;
        if (source.length() > 16000) return source;
        for (Rule rule : rules) {
            Matcher match = rule.pattern.matcher(source);
            if (!match.matches()) continue;
            Map<Integer, String> values = new LinkedHashMap<>();
            boolean consistent = true;
            for (int i = 0; i < rule.indices.size(); i++) {
                int slot = rule.indices.get(i);
                String value = match.group(i + 1);
                if (values.containsKey(slot) && !values.get(slot).equals(value)) { consistent = false; break; }
                values.put(slot, value);
            }
            if (!consistent) continue;
            // Replace only template tokens. A captured name containing {1} stays literal.
            Matcher outputSlots = SLOT.matcher(rule.target);
            StringBuffer output = new StringBuffer();
            while (outputSlots.find()) {
                String value = values.get(Integer.parseInt(outputSlots.group(1)));
                outputSlots.appendReplacement(output, Matcher.quoteReplacement(value == null ? outputSlots.group() : value));
            }
            outputSlots.appendTail(output);
            return output.toString();
        }
        return source; // Unknown provider details retain their original wording.
    }

    public static String format(String template, Object... values) {
        Matcher slots = SLOT.matcher(template);
        StringBuffer output = new StringBuffer();
        while (slots.find()) {
            int index = Integer.parseInt(slots.group(1));
            slots.appendReplacement(output, Matcher.quoteReplacement(index < values.length ? String.valueOf(values[index]) : slots.group()));
        }
        slots.appendTail(output);
        return output.toString();
    }

    private static final class Rule {
        final Pattern pattern;
        final String target;
        final List<Integer> indices;
        final int length;
        Rule(Pattern pattern, String target, List<Integer> indices, int length) {
            this.pattern = pattern; this.target = target; this.indices = indices; this.length = length;
        }
    }
}
