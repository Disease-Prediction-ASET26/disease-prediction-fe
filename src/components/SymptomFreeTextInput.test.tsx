import { render, screen } from '@testing-library/react';
import { SymptomFreeTextInput, MAX_FREE_TEXT_LENGTH } from './SymptomFreeTextInput';

describe('SymptomFreeTextInput', () => {
  it('limits symptom descriptions to the API character bound', () => {
    render(<SymptomFreeTextInput value="" onChange={() => undefined} />);

    expect(screen.getByLabelText('Describe your symptoms')).toHaveAttribute(
      'maxLength',
      String(MAX_FREE_TEXT_LENGTH),
    );
  });
});
