import { render, screen } from '@testing-library/react-native';

import { EmptyState } from '@/components/EmptyState';

describe('EmptyState', () => {
  it('renders title, description and availability badge', async () => {
    await render(
      <EmptyState title="Your closet is empty" description="Add a garment" availability="Arrives in v0.3" />,
    );
    expect(screen.getByText('Your closet is empty')).toBeTruthy();
    expect(screen.getByText('Add a garment')).toBeTruthy();
    expect(screen.getByText('Arrives in v0.3')).toBeTruthy();
  });
});
