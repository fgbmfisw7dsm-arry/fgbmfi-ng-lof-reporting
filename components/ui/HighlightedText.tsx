import React from 'react';
import { normalizeText, tokenizeQuery } from '../../services/userSearch';

interface HighlightedTextProps {
  text: string;
  query: string;
}

/**
 * Highlights the words of `text` that match any search token.
 * Word-level (rather than exact-substring) highlighting keeps accent-insensitive
 * matches correct without having to map normalised indices back to the original
 * string.
 */
const HighlightedText: React.FC<HighlightedTextProps> = ({ text, query }) => {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return <>{text}</>;

  return (
    <>
      {text.split(/(\s+)/).map((part, index) => {
        if (!part.trim()) return <React.Fragment key={index}>{part}</React.Fragment>;

        const isMatch = tokens.some((token) => normalizeText(part).includes(token));
        if (!isMatch) return <React.Fragment key={index}>{part}</React.Fragment>;

        return (
          <mark key={index} className="bg-fgbmfi-gold/50 text-gray-900 rounded px-0.5">
            {part}
          </mark>
        );
      })}
    </>
  );
};

export default HighlightedText;
