# manage-account

## account_access

The website's `/signin` page and Homestead's tray offer the same account actions
for a signed-out person: Create account and Sign in. Both offer Sign out when
signed in.

Create account collects a username and a password, shows the notice `Usernames
are public, and a lost password cannot be reset. Be kind, and do not publish
spam, malware, or apps that collect data about visitors.`, and offers a `Sign
up` button. Both surfaces send the username and password to the same site and
show its reason in place when it rejects them: `Username must be 3-32 lowercase
letters, digits, or _, and not a reserved word.`, `Password must be at least 8
characters.`, or `That username is taken.` A rejected signup creates nothing and
leaves the person signed out. A successful signup signs the person in
immediately, and Homestead saves the session without saving the password.

Neither surface offers changing a password.
