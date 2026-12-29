import sys; sys.path.insert(0, '/tmp/bl/s'); out = sys.argv[2]; exec(open('/tmp/bl/s/%s_post.py' % sys.argv[1]).read())
