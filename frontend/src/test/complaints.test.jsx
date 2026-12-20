import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import Complaints from '../pages/Complaints';
import { validateComplaint } from '../pages/NewComplaint';

const good = { title: 'Broken light', description: 'The light has been off for a week', category: 'c1', subcategory: 'Not working', address: 'Station Road', landmark: 'Bus stop', occurredAt: '2020-01-01T10:00' };
const point = { lat: 22, lng: 73 };
const photo = { type: 'image/png', size: 100 };

describe('complaint submission validation', () => {
  it.each([
    [{ title: 'abc' }, point, [photo], 'Title must be at least 5 characters'],
    [{ category: '' }, point, [photo], 'Choose a category'],
    [{}, null, [photo], 'Pin the location on the map'],
    [{ landmark: '' }, point, [photo], 'Enter a nearby landmark'],
    [{}, point, [], 'Add at least one photo'],
    [{}, point, [{ type: 'text/html', size: 1 }], 'Photos must be JPEG, PNG or WebP'],
    [{}, point, [{ type: 'image/png', size: 9e6 }], 'Each photo must be 5 MB or smaller'],
    [{}, point, [photo], ''],
  ])('%j -> "%s"', (over, p, files, expected) => {
    expect(validateComplaint({ ...good, ...over }, p, files)).toBe(expected);
  });
});

describe('complaint filtering', () => {
  it('sends the selected status to the API', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [], meta: { page: 1, totalPages: 0 } } });
    get.mockImplementation((url) => Promise.resolve({ data: { data: url.includes('lookups') ? { categories: [], areas: [] } : [], meta: {} } }));
    render(<MemoryRouter><Complaints /></MemoryRouter>);
    await screen.findByText('No complaints found');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'RESOLVED' } });
    await waitFor(() => expect(get).toHaveBeenCalledWith('/complaints', expect.objectContaining({ params: { page: 1, status: 'RESOLVED' } })));
  });
});
