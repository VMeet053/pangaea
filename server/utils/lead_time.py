def branch_time_zone(branch):
    branch = branch or {}
    country = str(branch.get('country') or '').strip().casefold()
    if country in ('india', 'in', 'ind'):
        return 'Asia/Kolkata'
    if country in ('australia', 'au', 'aus'):
        location = ' '.join(str(branch.get(key) or '') for key in ('name', 'city', 'state')).casefold()
        for names, zone in [
            (('perth', 'western australia'), 'Australia/Perth'),
            (('brisbane', 'queensland'), 'Australia/Brisbane'),
            (('adelaide', 'south australia'), 'Australia/Adelaide'),
            (('darwin', 'northern territory'), 'Australia/Darwin'),
            (('hobart', 'tasmania'), 'Australia/Hobart'),
            (('sydney', 'new south wales'), 'Australia/Sydney'),
        ]:
            if any(name in location for name in names):
                return zone
        return 'Australia/Melbourne'
    return 'UTC'
